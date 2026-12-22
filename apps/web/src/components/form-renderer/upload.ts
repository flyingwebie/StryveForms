import { apiBase } from "@/lib/api-url";

export interface UploadedFile {
	name: string;
	originalName: string;
	size: number;
}

/** The server turned the file down for a reason the respondent can act on (size, type). */
export class UploadRejectedError extends Error {}

const CLIENT_ERROR_MIN = 400;
const SERVER_ERROR_MIN = 500;

function rejection(xhr: XMLHttpRequest): Error {
	if (xhr.status >= CLIENT_ERROR_MIN && xhr.status < SERVER_ERROR_MIN) {
		try {
			const { message } = JSON.parse(xhr.responseText) as { message?: unknown };
			if (typeof message === "string" && message) {
				return new UploadRejectedError(message);
			}
		} catch {
			// Not JSON: fall through to the generic error.
		}
	}
	return new Error(`Upload failed with status ${xhr.status}.`);
}

/** Uploads one file to the server's `/api/uploads` endpoint, returning its stored name. */
export async function uploadFile(
	file: File,
	slug: string,
	fieldId: string,
	onProgress?: (fraction: number) => void,
	/** The form's password, when the respondent unlocked a protected form. */
	password?: string,
	/** The form's language, so a refusal comes back in it. */
	language?: string
): Promise<UploadedFile> {
	return await new Promise<UploadedFile>((resolve, reject) => {
		const xhr = new XMLHttpRequest();
		const form = new FormData();
		form.append("file", file);
		form.append("slug", slug);
		form.append("fieldId", fieldId);
		if (language) {
			form.append("language", language);
		}
		if (password) {
			form.append("password", password);
		}

		xhr.upload.addEventListener("progress", (event) => {
			if (event.lengthComputable && onProgress) {
				onProgress(event.loaded / event.total);
			}
		});
		xhr.addEventListener("load", () => {
			if (xhr.status >= 200 && xhr.status < 300) {
				try {
					resolve(JSON.parse(xhr.responseText) as UploadedFile);
				} catch {
					reject(new Error("Upload response was not valid JSON."));
				}
			} else {
				reject(rejection(xhr));
			}
		});
		xhr.addEventListener("error", () => reject(new Error("Upload failed.")));
		xhr.open("POST", `${apiBase()}/api/uploads`);
		xhr.send(form);
	});
}
