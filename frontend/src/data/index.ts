export type BookingTimelineEvent = {
  id?: string
  fromStatus?: string | null
  toStatus: string
  changedBy?: string
  notes?: string
  changedAt: string
}

export type Booking = {
  id: string
  dbId?: string
  customerId?: string
  customer: string
  phone: string
  email?: string
  vehicleId?: string
  vehicle: string
  plate: string
  year?: number | string
  make?: string
  model?: string
  serviceId?: string
  service: string
  servicePrice?: number | string
  serviceDescription?: string
  time: string
  date?: string
  scheduledAt?: string
  durationMinutes?: number
  technician: string
  technicianId?: string
  status: string
  source: string
  internalNotes?: string
  customerComplaint?: string
  createdAt?: string
  updatedAt?: string
  workOrderId?: string
  workOrderReference?: string
  invoiceReference?: string
  invoiceAmount?: number | string
  paymentStatus?: string
  timeline?: BookingTimelineEvent[]
}

export type Job = {
  id: string
  jobReference?: string
  customer: string
  customerId?: string | null
  phone?: string
  vehicle: string
  vehicleId?: string | null
  plate: string
  vin?: string
  engineNumber?: string
  service: string
  technician: string
  status: string
  priority: string
  due: string
  amount: number
  internalNotes?: string
  customerComplaint?: string
  odometer?: number
  fuelLevel?: string
  inspectionChecks?: string[]
  completionChecks?: string[]
  inspectionConditions?: Record<string, string>
}

export const money = (amount?: number | string | null): string => {
  if (amount === undefined || amount === null) return "PKR 0"
  const num = typeof amount === "number" ? amount : Number(amount)
  if (isNaN(num)) return "PKR 0"
  return `PKR ${num.toLocaleString("en-PK")}`
}

export const stages = [
  "Booked",
  "Checked In",
  "Inspection",
  "Awaiting Approval",
  "Ready to Start",
  "In Progress",
  "Waiting for Parts",
  "Quality Check",
  "Ready for Pickup",
  "Delivered",
]

export const initialBookings: Booking[] = []

export const initialJobs: Job[] = []

export type Row = Record<string, string | number>

export const directories: Record<
  string,
  {
    columns: string[]
    rows: Row[]
    action: string
    description: string
  }
> = {
  customers: {
    columns: ["Name", "Phone", "Vehicles", "Visits", "Last visit", "Balance"],
    action: "Add Customer",
    description: "Know your customers. Build lasting relationships.",
    rows: [],
  },
  vehicles: {
    columns: [
      "Vehicle",
      "Registration",
      "Customer",
      "Year",
      "Mileage",
      "Engine Number",
      "Last service",
    ],
    action: "Add Vehicle",
    description: "Every vehicle, with its complete workshop history.",
    rows: [],
  },
  services: {
    columns: ["Service", "Category", "Duration", "Price", "Status"],
    action: "Add Service",
    description: "Manage the services your workshop does best.",
    rows: [],
  },
  estimates: {
    columns: [
      "Reference",
      "Customer",
      "Vehicle",
      "Work order",
      "Total",
      "Status",
    ],
    action: "New Estimate",
    description: "Clear pricing. Explicit approvals. No surprises.",
    rows: [],
  },
  invoices: {
    columns: [
      "Invoice",
      "Customer",
      "Phone",
      "Workshop",
      "Work order",
      "Quantity",
      "Amount",
      "Total",
      "Issued",
      "Due date",
      "Status",
    ],
    action: "New Invoice",
    description: "Track what is invoiced, collected and still outstanding.",
    rows: [],
  },
  employees: {
    columns: ["Employee", "Role", "Specialty", "Assigned jobs", "Status"],
    action: "Invite Employee",
    description: "The people who keep your workshop moving.",
    rows: [],
  },
  parts: {
    columns: [
      "Part",
      "SKU",
      "On hand",
      "Reserved",
      "Reorder at",
      "Unit cost",
      "Status",
    ],
    action: "Add Part",
    description: "The right parts, in stock, when your team needs them.",
    rows: [],
  },
  suppliers: {
    columns: ["Supplier", "Contact", "Category", "Phone", "Status"],
    action: "Add Supplier",
    description: "Reliable partners for every repair.",
    rows: [],
  },
  "purchase-orders": {
    columns: [
      "Reference",
      "Supplier",
      "Order date",
      "Expected arrival",
      "Total",
      "Status",
    ],
    action: "New Purchase Order",
    description: "Order, track and receive your workshop supplies.",
    rows: [],
  },
  offers: {
    columns: [
      "Offer",
      "Discount",
      "Eligible service",
      "Redemptions",
      "Ends",
      "Status",
    ],
    action: "Create Offer",
    description: "Give customers another reason to choose your workshop.",
    rows: [],
  },
  redemptions: {
    columns: [
      "Reference",
      "Offer",
      "Customer",
      "Booking",
      "Discount",
      "Status",
    ],
    action: "",
    description: "Trace every perk, from validation to redemption.",
    rows: [],
  },
  expenses: {
    columns: [
      "Reference",
      "Description",
      "Category",
      "Issue Date",
      "Amount",
      "Status",
    ],
    action: "Record Expense",
    description:
      "Recorded operating expenses, not a reconciled accounting ledger.",
    rows: [],
  },
}
