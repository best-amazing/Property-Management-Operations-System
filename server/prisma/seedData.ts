export interface PipelineCategoryField {
  label: string;
  options: string[];
}

export interface PipelineTagField {
  label: string;
  options: string[];
}

// Pipeline categories from the reference design (pmos-pipeline-board html).
// Shared so the categories-only seed (prisma/seedCategories.ts) updates existing
// pipelines with the same data.
export const PIPELINE_CATEGORY_FIELDS: Record<string, PipelineCategoryField> = {
  leasing: { label: "Source", options: ["Zillow", "Apartments.com", "MLS", "Referral", "Drive-by", "Other"] },
  maintenance: { label: "Category", options: ["HVAC", "Plumbing", "Electrical", "General", "Appliance"] },
  turns: { label: "Turn Size", options: ["Light Turn", "Standard Turn", "Heavy Turn"] },
  escalation: { label: "Violation Type", options: ["Non-payment", "Noise", "Damage", "Lease Violation", "Illegal Activity", "Unauthorized Occupant", "Habitability"] },
  utilities: { label: "Task Category", options: ["Water Account", "Sewer Account", "Electric Account", "Gas Account", "Trash Service", "Balance Verification", "Shutoff Prevention", "Payment Confirmation"] },
  financial_ops: { label: "Task Category", options: ["Cash Flow Report", "Income Reconciliation", "Expense Reconciliation", "Loan Payment Verification", "Operating Expense Report", "Financial Review", "Payment Processing", "Discrepancy Investigation", "Profitability Assessment"] },
  taxes_compliance: { label: "Task Category", options: ["Property Tax", "Tax Lien", "POS Application", "Certificate of Compliance", "Municipal Inspection", "Property Violation", "Permit Application", "Licensing Renewal", "Legal Notice", "Court Follow-Up", "Eviction Coordination"] },
  financing_banking: { label: "Task Category", options: ["Cash-Out Refinance", "Loan Renewal", "Credit Union Follow-Up", "Bank Account Inquiry", "Loan Documentation", "Insurance Renewal", "Insurance Claim", "Loan Payoff", "Term Comparison", "Feasibility Assessment"] },
  general_admin: { label: "Task Category", options: ["SOP Development", "Software Research", "PMOS Update", "Internal Meeting", "Admin Documentation", "Special Project", "Management Directive", "Research Assignment", "Process Improvement"] },
};

// Tag/priority dropdowns per pipeline — values still live on the ticket's `tag`
// column so SLA/overdue tracking and card chips keep working.
const GENERAL_OPS_PRIORITY_OPTIONS = ["P1 — Critical", "P2 — High", "P3 — Normal", "P4 — Low"];

export const PIPELINE_TAG_FIELDS: Record<string, PipelineTagField> = {
  leasing: { label: "Lead Temp", options: ["Hot", "Warm", "Cold"] },
  maintenance: { label: "Urgency", options: ["Emergency", "Urgent", "Routine"] },
  turns: { label: "Priority", options: ["Rush", "Standard"] },
  escalation: { label: "Severity", options: ["Severe", "Moderate", "Minor"] },
  cold_calling: { label: "Motivation", options: ["High", "Medium", "Low"] },
  utilities: { label: "Priority", options: GENERAL_OPS_PRIORITY_OPTIONS },
  financial_ops: { label: "Priority", options: GENERAL_OPS_PRIORITY_OPTIONS },
  taxes_compliance: { label: "Priority", options: GENERAL_OPS_PRIORITY_OPTIONS },
  financing_banking: { label: "Priority", options: GENERAL_OPS_PRIORITY_OPTIONS },
  general_admin: { label: "Priority", options: GENERAL_OPS_PRIORITY_OPTIONS },
};