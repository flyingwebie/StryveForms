import type { FormField } from "@StryveForms/forms/types";

import type { FormTemplate } from "./templates";

/*
 * Built-in starter templates for common sectors. Each one only sets what a
 * new form needs (title, fields, a short intro); the form's own defaults
 * cover the rest. Field ids are stable so integrations mapped from a form
 * made with the template keep working.
 */

const options = (names: string[]) => ({
	options: names.map((name) => ({ id: name, name })),
});

const text = (
	id: string,
	name: string,
	extra: Partial<FormField> = {}
): FormField => ({ id, name, type: "text", ...extra });

const longText = (
	id: string,
	name: string,
	extra: Partial<FormField> = {}
): FormField => ({ id, name, type: "text", multi_lines: true, ...extra });

const email = (id = "email", name = "Email", required = true): FormField => ({
	id,
	name,
	type: "email",
	required,
	placeholder: "name@example.com",
});

const phone = (id = "phone", name = "Phone", required = false): FormField => ({
	id,
	name,
	type: "phone_number",
	required,
});

const date = (
	id: string,
	name: string,
	extra: Partial<FormField> = {}
): FormField => ({ id, name, type: "date", ...extra });

/** Single choice: radio buttons when `radio`, otherwise a dropdown. */
const choice = (
	id: string,
	name: string,
	values: string[],
	extra: Partial<FormField> & { radio?: boolean } = {}
): FormField => {
	const { radio = true, ...rest } = extra;
	return {
		id,
		name,
		type: "select",
		select: options(values),
		...(radio ? { without_dropdown: true } : {}),
		...rest,
	};
};

const multiChoice = (
	id: string,
	name: string,
	values: string[],
	extra: Partial<FormField> = {}
): FormField => ({
	id,
	name,
	type: "multi_select",
	without_dropdown: true,
	multi_select: options(values),
	...extra,
});

const consent = (id: string, name: string): FormField => ({
	id,
	name,
	type: "checkbox",
	required: true,
});

const intro = (id: string, html: string): FormField => ({
	id,
	name: "Introduction",
	type: "nf-text",
	content: html,
});

const signature = (id = "signature", name = "Signature"): FormField => ({
	id,
	name,
	type: "signature",
	required: true,
});

const fullName = (): FormField =>
	text("full_name", "Full name", { required: true, placeholder: "Your name" });

const AGREEMENT_SCALE = [
	"Strongly disagree",
	"Disagree",
	"Neutral",
	"Agree",
	"Strongly agree",
];

const matrix = (id: string, name: string, rows: string[]): FormField => ({
	id,
	name,
	type: "matrix",
	rows,
	columns: AGREEMENT_SCALE,
	selection_data: Object.fromEntries(rows.map((row) => [row, null])),
});

export const SECTOR_TEMPLATES: FormTemplate[] = [
	// ── Health ─────────────────────────────────────────────────────────────
	{
		slug: "appointment-request",
		name: "Appointment request",
		category: "Health",
		description: "Let patients or clients ask for an appointment slot.",
		structure: {
			title: "Request an appointment",
			properties: [
				intro(
					"intro",
					"<p>Tell us when suits you and we'll confirm your appointment by email.</p>"
				),
				fullName(),
				email(),
				phone("phone", "Phone", true),
				choice(
					"service",
					"Service",
					["Consultation", "Follow-up", "Check-up", "Other"],
					{ radio: false, required: true }
				),
				date("preferred_date", "Preferred date", {
					required: true,
					disable_past_dates: true,
				}),
				choice("preferred_time", "Preferred time", [
					"Morning",
					"Afternoon",
					"Evening",
				]),
				longText("notes", "Anything we should know?"),
			],
		},
	},
	{
		slug: "patient-intake",
		name: "Patient intake",
		category: "Health",
		description: "New-patient details, medical history and consent.",
		structure: {
			title: "New patient form",
			properties: [
				fullName(),
				date("date_of_birth", "Date of birth", {
					required: true,
					disable_future_dates: true,
				}),
				email(),
				phone("phone", "Phone", true),
				text("address", "Home address"),
				text("emergency_contact", "Emergency contact (name and phone)", {
					required: true,
				}),
				multiChoice("conditions", "Do you have any of these conditions?", [
					"Asthma",
					"Diabetes",
					"Heart condition",
					"High blood pressure",
					"Allergies",
					"None of these",
				]),
				longText("medications", "Current medications"),
				longText("allergies", "Allergies (medicines, food, other)"),
				consent(
					"consent",
					"I confirm this information is correct and consent to treatment"
				),
				signature(),
			],
		},
	},

	// ── Education ──────────────────────────────────────────────────────────
	{
		slug: "course-enrollment",
		name: "Course enrollment",
		category: "Education",
		description: "Student details, course choice and how they'll pay.",
		structure: {
			title: "Course enrollment",
			properties: [
				fullName(),
				email(),
				phone(),
				date("date_of_birth", "Date of birth", { disable_future_dates: true }),
				choice(
					"course",
					"Course",
					["Beginner", "Intermediate", "Advanced", "Exam preparation"],
					{ radio: false, required: true }
				),
				choice(
					"schedule",
					"Schedule",
					["Weekday mornings", "Weekday evenings", "Weekends"],
					{
						required: true,
					}
				),
				choice("level", "Current level", ["None", "Basic", "Good", "Fluent"]),
				choice("payment", "Payment method", [
					"Card",
					"Bank transfer",
					"Invoice",
				]),
				consent("terms", "I accept the enrollment terms"),
			],
		},
	},
	{
		slug: "course-evaluation",
		name: "Course evaluation",
		category: "Education",
		description: "End-of-course feedback on content, teaching and pace.",
		structure: {
			title: "Course evaluation",
			properties: [
				text("course", "Course name", { required: true }),
				text("instructor", "Instructor"),
				matrix("ratings", "How much do you agree?", [
					"The content was relevant",
					"The instructor explained things clearly",
					"The pace was right",
					"The materials were useful",
				]),
				{
					id: "overall",
					name: "Overall rating",
					type: "rating",
					rating_max_value: 5,
					required: true,
				},
				longText("best", "What did you like most?"),
				longText("improve", "What could we improve?"),
			],
		},
	},
	{
		slug: "trip-permission",
		name: "School trip permission",
		category: "Education",
		description: "Parent or guardian consent for a trip, with a signature.",
		structure: {
			title: "Trip permission slip",
			properties: [
				text("student_name", "Student name", { required: true }),
				text("class", "Class / year group", { required: true }),
				text("guardian_name", "Parent or guardian name", { required: true }),
				phone("guardian_phone", "Emergency phone", true),
				longText("medical", "Medical needs or allergies"),
				choice(
					"photo_consent",
					"May we take photos of your child?",
					["Yes", "No"],
					{
						required: true,
					}
				),
				consent(
					"permission",
					"I give permission for my child to attend the trip"
				),
				signature("signature", "Parent or guardian signature"),
			],
		},
	},

	// ── Sales & marketing ──────────────────────────────────────────────────
	{
		slug: "quote-request",
		name: "Quote request",
		category: "Sales",
		description: "Capture leads with their project, budget and timeline.",
		structure: {
			title: "Request a quote",
			properties: [
				fullName(),
				email(),
				phone(),
				text("company", "Company"),
				multiChoice(
					"services",
					"What do you need?",
					["Website", "Branding", "Marketing", "Hosting", "Something else"],
					{ required: true }
				),
				choice(
					"budget",
					"Budget",
					["Under €1,000", "€1,000–€5,000", "€5,000–€20,000", "Over €20,000"],
					{ radio: false }
				),
				choice("timeline", "When do you want to start?", [
					"As soon as possible",
					"Within a month",
					"In 1–3 months",
					"Just exploring",
				]),
				longText("details", "Project details", { required: true }),
			],
		},
	},
	{
		slug: "product-order",
		name: "Product order",
		category: "Sales",
		description: "A simple order form with quantities and delivery details.",
		structure: {
			title: "Place an order",
			properties: [
				fullName(),
				email(),
				phone("phone", "Phone", true),
				choice(
					"product",
					"Product",
					["Starter pack", "Standard pack", "Premium pack"],
					{
						radio: false,
						required: true,
					}
				),
				{
					id: "quantity",
					name: "Quantity",
					type: "number",
					required: true,
					prefill: 1,
				},
				choice(
					"delivery",
					"Delivery",
					["Standard delivery", "Express delivery", "Collect in store"],
					{
						required: true,
					}
				),
				longText("address", "Delivery address"),
				longText("notes", "Order notes"),
			],
		},
	},
	{
		slug: "newsletter-signup",
		name: "Newsletter sign-up",
		category: "Marketing",
		description: "Grow your mailing list with interests and consent.",
		structure: {
			title: "Join our newsletter",
			properties: [
				text("first_name", "First name", { required: true }),
				email(),
				multiChoice("interests", "What would you like to hear about?", [
					"News",
					"Offers",
					"Events",
					"Tips and guides",
				]),
				choice("frequency", "How often?", ["Weekly", "Monthly"]),
				consent(
					"consent",
					"I agree to receive emails and know I can unsubscribe at any time"
				),
			],
		},
	},

	// ── Feedback ───────────────────────────────────────────────────────────
	{
		slug: "nps-survey",
		name: "Net Promoter Score",
		category: "Feedback",
		description: "The classic 0–10 question with a follow-up reason.",
		structure: {
			title: "Quick question",
			properties: [
				{
					id: "nps",
					name: "How likely are you to recommend us to a friend or colleague?",
					type: "scale",
					scale_min_value: 0,
					scale_max_value: 10,
					scale_step_value: 1,
					required: true,
				},
				longText("reason", "What's the main reason for your score?"),
				email("email", "Email (optional, if you'd like a reply)", false),
			],
		},
	},
	{
		slug: "event-feedback",
		name: "Event feedback",
		category: "Feedback",
		description: "Find out what attendees thought of your event.",
		structure: {
			title: "How was the event?",
			properties: [
				{
					id: "overall",
					name: "Overall, how was the event?",
					type: "rating",
					rating_max_value: 5,
					required: true,
				},
				multiChoice("highlights", "What did you enjoy?", [
					"Speakers",
					"Networking",
					"Venue",
					"Food",
					"Organisation",
				]),
				choice("attend_again", "Would you come again?", ["Yes", "Maybe", "No"]),
				longText("suggestions", "Suggestions for next time"),
			],
		},
	},

	// ── HR ─────────────────────────────────────────────────────────────────
	{
		slug: "employee-satisfaction",
		name: "Employee satisfaction",
		category: "HR",
		description: "An anonymous pulse survey on workload, team and growth.",
		structure: {
			title: "Employee satisfaction survey",
			properties: [
				intro(
					"intro",
					"<p>This survey is anonymous. Please answer honestly — it helps us improve.</p>"
				),
				choice(
					"department",
					"Department",
					["Operations", "Sales", "Support", "Finance", "Other"],
					{
						radio: false,
					}
				),
				matrix("statements", "How much do you agree?", [
					"I enjoy my work",
					"My workload is manageable",
					"I feel supported by my manager",
					"I can grow here",
					"I would recommend working here",
				]),
				longText("change", "One thing you would change"),
			],
		},
	},
	{
		slug: "leave-request",
		name: "Leave request",
		category: "HR",
		description: "Holiday, sick and other leave, with dates and cover.",
		structure: {
			title: "Leave request",
			properties: [
				fullName(),
				email("email", "Work email"),
				choice(
					"leave_type",
					"Type of leave",
					[
						"Annual leave",
						"Sick leave",
						"Parental leave",
						"Unpaid leave",
						"Other",
					],
					{ required: true }
				),
				date("dates", "Dates", { date_range: true, required: true }),
				text("cover", "Who will cover for you?"),
				longText("reason", "Notes for your manager"),
			],
		},
	},
	{
		slug: "employee-onboarding",
		name: "Employee onboarding",
		category: "HR",
		description: "Collect a new starter's personal, bank and IT details.",
		structure: {
			title: "Welcome aboard",
			properties: [
				fullName(),
				email("personal_email", "Personal email"),
				phone("phone", "Phone", true),
				date("start_date", "Start date", { required: true }),
				text("address", "Home address", { required: true }),
				text("emergency_contact", "Emergency contact (name and phone)", {
					required: true,
				}),
				text("iban", "Bank account (IBAN)"),
				choice("tshirt", "T-shirt size", ["XS", "S", "M", "L", "XL", "XXL"], {
					radio: false,
				}),
				multiChoice("equipment", "Equipment you need", [
					"Laptop",
					"Monitor",
					"Headset",
					"Phone",
				]),
				{
					id: "documents",
					name: "ID and contract documents",
					type: "files",
					multiple: true,
					allowed_file_types: "pdf,jpg,jpeg,png",
				},
			],
		},
	},
	{
		slug: "timesheet",
		name: "Monthly timesheet",
		category: "HR",
		description: "Hours worked, overtime and approval for one month.",
		structure: {
			title: "Monthly timesheet",
			properties: [
				fullName(),
				email("email", "Work email"),
				date("month", "Period", { date_range: true, required: true }),
				{
					id: "hours",
					name: "Regular hours",
					type: "number",
					required: true,
				},
				{ id: "overtime", name: "Overtime hours", type: "number" },
				{ id: "days_off", name: "Days off taken", type: "number" },
				longText("notes", "Notes"),
				consent("confirm", "I confirm these hours are correct"),
				signature(),
			],
		},
	},

	// ── Real estate & hospitality ──────────────────────────────────────────
	{
		slug: "maintenance-request",
		name: "Maintenance request",
		category: "Real estate",
		description: "Tenants report a problem, its urgency and photos.",
		structure: {
			title: "Property maintenance request",
			properties: [
				fullName(),
				email(),
				phone("phone", "Phone", true),
				text("property", "Property address", { required: true }),
				choice(
					"area",
					"Where is the problem?",
					[
						"Kitchen",
						"Bathroom",
						"Bedroom",
						"Living area",
						"Heating / hot water",
						"Outside",
						"Other",
					],
					{ radio: false, required: true }
				),
				choice(
					"urgency",
					"How urgent is it?",
					["Emergency (safety risk)", "Urgent (within 48 hours)", "Routine"],
					{ required: true }
				),
				longText("description", "Describe the problem", { required: true }),
				{
					id: "photos",
					name: "Photos",
					type: "files",
					multiple: true,
					allowed_file_types: "jpg,jpeg,png,heic,mp4",
				},
				choice("access", "May we enter if you're not home?", ["Yes", "No"]),
			],
		},
	},
	{
		slug: "rental-application",
		name: "Rental application",
		category: "Real estate",
		description: "Applicant, employment and reference details for a let.",
		structure: {
			title: "Rental application",
			properties: [
				fullName(),
				email(),
				phone("phone", "Phone", true),
				text("property", "Property you're applying for", { required: true }),
				date("move_in", "Preferred move-in date", { disable_past_dates: true }),
				{ id: "occupants", name: "Number of occupants", type: "number" },
				choice(
					"employment",
					"Employment status",
					["Employed", "Self-employed", "Student", "Retired", "Other"],
					{ radio: false }
				),
				text("employer", "Employer and job title"),
				text("reference", "Previous landlord reference (name and phone)"),
				choice("pets", "Do you have pets?", ["No", "Yes"]),
				consent("consent", "I consent to reference and background checks"),
			],
		},
	},
	{
		slug: "property-inspection",
		name: "Property inspection checklist",
		category: "Real estate",
		description: "Room-by-room condition check with photos and sign-off.",
		structure: {
			title: "Property inspection",
			properties: [
				text("property", "Property address", { required: true }),
				text("inspector", "Inspector", { required: true }),
				date("inspection_date", "Inspection date", {
					required: true,
					prefill_today: true,
				}),
				{
					id: "condition",
					name: "Condition by area",
					type: "matrix",
					rows: ["Kitchen", "Bathroom", "Bedrooms", "Living area", "Exterior"],
					columns: ["Good", "Fair", "Needs repair"],
					selection_data: {
						Bathroom: null,
						Bedrooms: null,
						Exterior: null,
						Kitchen: null,
						"Living area": null,
					},
				},
				multiChoice("safety", "Safety checks passed", [
					"Smoke alarms",
					"Carbon monoxide alarm",
					"Fire blanket",
					"Locks and keys",
				]),
				longText("issues", "Issues found"),
				{
					id: "photos",
					name: "Photos",
					type: "files",
					multiple: true,
					allowed_file_types: "jpg,jpeg,png,heic",
				},
				signature("signature", "Inspector signature"),
			],
		},
	},
	{
		slug: "guest-departure-feedback",
		name: "Guest stay feedback",
		category: "Hospitality",
		description: "Ask guests about their stay before or after they leave.",
		structure: {
			title: "How was your stay?",
			properties: [
				text("name", "Name"),
				date("stay_dates", "Dates of stay", { date_range: true }),
				{
					id: "ratings",
					name: "Rate your stay",
					type: "matrix",
					rows: [
						"Cleanliness",
						"Comfort",
						"Location",
						"Staff",
						"Value for money",
					],
					columns: ["Poor", "Fair", "Good", "Excellent"],
					selection_data: {
						Cleanliness: null,
						Comfort: null,
						Location: null,
						Staff: null,
						"Value for money": null,
					},
				},
				{
					id: "recommend",
					name: "How likely are you to recommend us?",
					type: "scale",
					scale_min_value: 0,
					scale_max_value: 10,
					scale_step_value: 1,
				},
				longText("comments", "Anything else to share?"),
			],
		},
	},
	{
		slug: "hotel-booking",
		name: "Room booking enquiry",
		category: "Hospitality",
		description: "Dates, guests, room type and special requests.",
		structure: {
			title: "Book your stay",
			properties: [
				fullName(),
				email(),
				phone(),
				date("stay", "Check-in and check-out", {
					date_range: true,
					disable_past_dates: true,
					required: true,
				}),
				{
					id: "adults",
					name: "Adults",
					type: "number",
					required: true,
					prefill: 2,
				},
				{ id: "children", name: "Children", type: "number" },
				choice(
					"room",
					"Room type",
					["Single", "Double", "Twin", "Family", "Suite"],
					{
						radio: false,
						required: true,
					}
				),
				multiChoice("extras", "Extras", [
					"Breakfast",
					"Airport transfer",
					"Parking",
					"Late check-out",
				]),
				longText("requests", "Special requests"),
			],
		},
	},
	{
		slug: "table-reservation",
		name: "Table reservation",
		category: "Hospitality",
		description: "Restaurant bookings with party size and occasion.",
		structure: {
			title: "Reserve a table",
			properties: [
				fullName(),
				phone("phone", "Phone", true),
				email("email", "Email", false),
				date("when", "Date and time", {
					with_time: true,
					disable_past_dates: true,
					required: true,
				}),
				{
					id: "party_size",
					name: "Party size",
					type: "number",
					required: true,
					prefill: 2,
				},
				choice(
					"occasion",
					"Occasion",
					["None", "Birthday", "Anniversary", "Business"],
					{
						radio: false,
					}
				),
				longText("dietary", "Dietary requirements"),
			],
		},
	},

	// ── Events ─────────────────────────────────────────────────────────────
	{
		slug: "webinar-registration",
		name: "Webinar registration",
		category: "Events",
		description: "Sign people up for an online session.",
		structure: {
			title: "Register for the webinar",
			properties: [
				fullName(),
				email(),
				text("company", "Company"),
				text("job_title", "Job title"),
				choice(
					"session",
					"Session",
					["Live session", "Send me the recording"],
					{
						required: true,
					}
				),
				longText("questions", "Questions for the speaker"),
				consent("consent", "I agree to be contacted about this webinar"),
			],
		},
	},

	// ── Nonprofit ──────────────────────────────────────────────────────────
	{
		slug: "volunteer-signup",
		name: "Volunteer sign-up",
		category: "Nonprofit",
		description: "Availability, skills and interests of new volunteers.",
		structure: {
			title: "Volunteer with us",
			properties: [
				fullName(),
				email(),
				phone(),
				multiChoice(
					"availability",
					"When are you available?",
					[
						"Weekday mornings",
						"Weekday afternoons",
						"Weekday evenings",
						"Weekends",
					],
					{ required: true }
				),
				multiChoice("interests", "What would you like to help with?", [
					"Events",
					"Fundraising",
					"Admin",
					"Social media",
					"Driving",
				]),
				longText("experience", "Relevant experience"),
				choice(
					"background_check",
					"Have you been vetted or background checked before?",
					["Yes", "No"]
				),
			],
		},
	},
	{
		slug: "donation-pledge",
		name: "Donation pledge",
		category: "Nonprofit",
		description: "Pledge an amount, choose how often and leave a message.",
		structure: {
			title: "Make a pledge",
			properties: [
				fullName(),
				email(),
				choice("amount", "Amount", ["€10", "€25", "€50", "€100", "Other"], {
					required: true,
				}),
				{ id: "other_amount", name: "Other amount (€)", type: "number" },
				choice("frequency", "How often?", ["Once", "Monthly", "Yearly"], {
					required: true,
				}),
				choice("anonymous", "Show my name on the supporters list?", [
					"Yes",
					"No",
				]),
				longText("message", "Message"),
			],
		},
	},

	// ── Support & operations ───────────────────────────────────────────────
	{
		slug: "support-ticket",
		name: "Support ticket",
		category: "Support",
		description: "Customers describe an issue with priority and screenshots.",
		structure: {
			title: "Get help",
			properties: [
				fullName(),
				email(),
				choice(
					"topic",
					"Topic",
					[
						"Billing",
						"Technical problem",
						"Account",
						"Feature request",
						"Other",
					],
					{
						radio: false,
						required: true,
					}
				),
				choice("priority", "Priority", ["Low", "Normal", "High", "Urgent"], {
					required: true,
				}),
				text("subject", "Subject", { required: true }),
				longText("description", "Describe the issue", { required: true }),
				{
					id: "attachments",
					name: "Screenshots or files",
					type: "files",
					multiple: true,
				},
			],
		},
	},
	{
		slug: "incident-report",
		name: "Incident report",
		category: "Operations",
		description: "Record what happened, who was involved and actions taken.",
		structure: {
			title: "Incident report",
			properties: [
				text("reported_by", "Reported by", { required: true }),
				date("when", "Date and time of incident", {
					with_time: true,
					disable_future_dates: true,
					required: true,
				}),
				text("location", "Location", { required: true }),
				choice(
					"type",
					"Type of incident",
					["Injury", "Near miss", "Property damage", "Security", "Other"],
					{ radio: false, required: true }
				),
				longText("description", "What happened?", { required: true }),
				longText("people", "People involved and witnesses"),
				longText("actions", "Actions taken"),
				{
					id: "evidence",
					name: "Photos or documents",
					type: "files",
					multiple: true,
				},
				signature(),
			],
		},
	},

	// ── Fitness & business ─────────────────────────────────────────────────
	{
		slug: "gym-membership",
		name: "Gym membership",
		category: "Fitness",
		description: "New member details, plan, goals and health declaration.",
		structure: {
			title: "Become a member",
			properties: [
				fullName(),
				email(),
				phone("phone", "Phone", true),
				date("date_of_birth", "Date of birth", { disable_future_dates: true }),
				choice(
					"plan",
					"Membership plan",
					["Monthly", "6 months", "Annual", "Student"],
					{
						required: true,
					}
				),
				multiChoice("goals", "Your goals", [
					"Lose weight",
					"Build strength",
					"Improve fitness",
					"Classes",
					"Rehabilitation",
				]),
				choice(
					"health",
					"Any medical condition we should know about?",
					["No", "Yes"],
					{
						required: true,
					}
				),
				longText("health_details", "If yes, please give details"),
				consent("waiver", "I accept the membership terms and liability waiver"),
				signature(),
			],
		},
	},
	{
		slug: "partner-application",
		name: "Partner application",
		category: "Business",
		description: "Agencies and resellers apply to partner with you.",
		structure: {
			title: "Become a partner",
			properties: [
				text("company", "Company name", { required: true }),
				{ id: "website", name: "Website", type: "url" },
				fullName(),
				email("email", "Work email"),
				phone(),
				text("country", "Country", { required: true }),
				choice(
					"partner_type",
					"Partnership type",
					["Reseller", "Referral", "Agency", "Technology"],
					{
						required: true,
					}
				),
				choice("size", "Company size", ["1–10", "11–50", "51–200", "200+"], {
					radio: false,
				}),
				longText("why", "Why do you want to partner with us?"),
				consent("terms", "I agree to the partner programme terms"),
			],
		},
	},
];
