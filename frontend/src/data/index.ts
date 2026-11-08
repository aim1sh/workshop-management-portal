export type Booking = {
  id: string
  customer: string
  phone: string
  vehicle: string
  plate: string
  service: string
  time: string
  date?: string
  technician: string
  status: string
  source: string
}
export type Job = {
  id: string
  customer: string
  vehicle: string
  plate: string
  service: string
  technician: string
  status: string
  priority: string
  due: string
  amount: number
  internalNotes?: string
  inspectionChecks?: string[]
  completionChecks?: string[]
  inspectionConditions?: Record<string, string>
}
export const money = (amount: number) => `PKR ${amount.toLocaleString("en-PK")}`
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
export const initialBookings: Booking[] = [
  {
    id: "BK-1048",
    customer: "Ahmed Khan",
    phone: "0300 1234567",
    vehicle: "Toyota Corolla",
    plate: "LEA-2847",
    service: "Oil & filter change",
    time: "09:00",
    technician: "Ali Raza",
    status: "Checked In",
    source: "PitPerks",
  },
  {
    id: "BK-1049",
    customer: "Sara Malik",
    phone: "0321 7654321",
    vehicle: "Honda Civic",
    plate: "LEB-9132",
    service: "Brake inspection",
    time: "09:30",
    technician: "Usman Shah",
    status: "In Progress",
    source: "Manual",
  },
  {
    id: "BK-1050",
    customer: "Bilal Ahmed",
    phone: "0333 9876543",
    vehicle: "Suzuki Swift",
    plate: "LED-5621",
    service: "Wheel alignment",
    time: "10:00",
    technician: "Hassan Ali",
    status: "Confirmed",
    source: "PitPerks",
  },
  {
    id: "BK-1051",
    customer: "Fatima Asif",
    phone: "0301 4567890",
    vehicle: "Kia Sportage",
    plate: "LEF-7084",
    service: "AC diagnostics",
    time: "10:30",
    technician: "Ali Raza",
    status: "Pending",
    source: "PitPerks",
  },
  {
    id: "BK-1052",
    customer: "Omar Farooq",
    phone: "0322 2345678",
    vehicle: "Hyundai Tucson",
    plate: "LEG-3390",
    service: "General inspection",
    time: "11:00",
    technician: "Usman Shah",
    status: "Confirmed",
    source: "Manual",
  },
  {
    id: "BK-1053",
    customer: "Ayesha Rehman",
    phone: "0302 8765432",
    vehicle: "Honda City",
    plate: "LEH-4206",
    service: "Battery check",
    time: "11:30",
    technician: "Hassan Ali",
    status: "Confirmed",
    source: "PitPerks",
  },
]
export const initialJobs: Job[] = [
  {
    id: "WO-2041",
    customer: "Ahmed Khan",
    vehicle: "Toyota Corolla",
    plate: "LEA-2847",
    service: "Oil & filter change",
    technician: "Ali Raza",
    status: "Inspection",
    priority: "Normal",
    due: "11:30 AM",
    amount: 8500,
  },
  {
    id: "WO-2042",
    customer: "Sara Malik",
    vehicle: "Honda Civic",
    plate: "LEB-9132",
    service: "Brake pads & rotor service",
    technician: "Usman Shah",
    status: "In Progress",
    priority: "High",
    due: "12:00 PM",
    amount: 24500,
  },
  {
    id: "WO-2038",
    customer: "Bilal Ahmed",
    vehicle: "Suzuki Swift",
    plate: "LED-5621",
    service: "Suspension & wheel alignment",
    technician: "Hassan Ali",
    status: "Awaiting Approval",
    priority: "Normal",
    due: "02:00 PM",
    amount: 18500,
  },
  {
    id: "WO-2039",
    customer: "Fatima Asif",
    vehicle: "Kia Sportage",
    plate: "LEF-7084",
    service: "AC compressor replacement",
    technician: "Ali Raza",
    status: "Waiting for Parts",
    priority: "High",
    due: "03:00 PM",
    amount: 42000,
  },
  {
    id: "WO-2040",
    customer: "Omar Farooq",
    vehicle: "Hyundai Tucson",
    plate: "LEG-3390",
    service: "Periodic maintenance",
    technician: "Usman Shah",
    status: "Ready for Pickup",
    priority: "Normal",
    due: "10:00 AM",
    amount: 15500,
  },
  {
    id: "WO-2043",
    customer: "Ayesha Rehman",
    vehicle: "Honda City",
    plate: "LEH-4206",
    service: "Battery replacement",
    technician: "Hassan Ali",
    status: "Quality Check",
    priority: "Normal",
    due: "01:00 PM",
    amount: 21000,
  },
]
export type Row = Record<string, string | number>
export const directories: Record<string, {
  columns: string[]
  rows: Row[]
  action: string
  description: string
}> = {
  customers: {
    columns: ["Name", "Phone", "Vehicles", "Visits", "Last visit", "Balance"],
    action: "Add Customer",
    description: "Know your customers. Build lasting relationships.",
    rows: initialBookings.map((b, i) => ({
      Name: b.customer,
      Phone: b.phone,
      Vehicles: 1,
      Visits: i + 2,
      "Last visit": "24 Oct 2024",
      Balance: money(i === 1 ? 24500 : i === 3 ? 42000 : 0),
    })),
  },
  vehicles: {
    columns: [
      "Vehicle",
      "Registration",
      "Customer",
      "Year",
      "Mileage",
      "Last service",
    ],
    action: "Add Vehicle",
    description: "Every vehicle, with its complete workshop history.",
    rows: initialBookings.map((b, i) => ({
      Vehicle: b.vehicle,
      Registration: b.plate,
      Customer: b.customer,
      Year: 2020 + (i % 4),
      Mileage: `${(42000 + i * 3200).toLocaleString()} km`,
      "Last service": "24 Oct 2024",
    })),
  },
  services: {
    columns: ["Service", "Category", "Duration", "Price", "Status"],
    action: "Add Service",
    description: "Manage the services your workshop does best.",
    rows: [
      ["Oil & filter change", "Maintenance", "45 min", "8,500"],
      ["Brake inspection", "Brakes", "30 min", "2,500"],
      ["Wheel alignment", "Tires & wheels", "45 min", "3,000"],
      ["AC diagnostics", "Air conditioning", "60 min", "4,500"],
      ["General inspection", "Diagnostics", "60 min", "3,500"],
      ["Battery replacement", "Electrical", "30 min", "21,000"],
    ].map((r) => ({
      Service: r[0],
      Category: r[1],
      Duration: r[2],
      Price: `PKR ${r[3]}`,
      Status: "Active",
    })),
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
    rows: initialJobs.slice(0, 4).map((j, i) => ({
      Reference: `EST-${1081 + i}`,
      Customer: j.customer,
      Vehicle: j.vehicle,
      "Work order": j.id,
      Total: money(j.amount),
      Status: ["Draft", "Approved", "Awaiting Approval", "Sent"][i],
    })),
  },
  invoices: {
    columns: [
      "Invoice",
      "Customer",
      "Work order",
      "Issued",
      "Amount",
      "Status",
    ],
    action: "New Invoice",
    description: "Track what is invoiced, collected and still outstanding.",
    rows: initialJobs.slice(0, 4).map((j, i) => ({
      Invoice: `INV-${3021 + i}`,
      Customer: j.customer,
      "Work order": j.id,
      Issued: "24 Oct 2024",
      Amount: money(j.amount),
      Status: ["Paid", "Unpaid", "Draft", "Overdue"][i],
    })),
  },
  employees: {
    columns: ["Employee", "Role", "Specialty", "Assigned jobs", "Status"],
    action: "Invite Employee",
    description: "The people who keep your workshop moving.",
    rows: [
      {
        Employee: "Ali Raza",
        Role: "Technician",
        Specialty: "Engine & AC",
        "Assigned jobs": 2,
        Status: "Active",
      },
      {
        Employee: "Usman Shah",
        Role: "Senior technician",
        Specialty: "Brakes & suspension",
        "Assigned jobs": 2,
        Status: "Active",
      },
      {
        Employee: "Hassan Ali",
        Role: "Technician",
        Specialty: "Electrical & tires",
        "Assigned jobs": 2,
        Status: "Active",
      },
      {
        Employee: "Zain Ahmed",
        Role: "Service advisor",
        Specialty: "Customer care",
        "Assigned jobs": 0,
        Status: "Active",
      },
    ],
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
    rows: [
      {
        Part: "Toyota oil filter",
        SKU: "FLT-TOY-001",
        "On hand": 3,
        Reserved: 1,
        "Reorder at": 5,
        "Unit cost": money(1200),
        Status: "Low Stock",
      },
      {
        Part: "5W-30 engine oil · 4L",
        SKU: "OIL-5W30-04",
        "On hand": 4,
        Reserved: 2,
        "Reorder at": 6,
        "Unit cost": money(6500),
        Status: "Low Stock",
      },
      {
        Part: "Honda front brake pads",
        SKU: "BRK-HON-012",
        "On hand": 12,
        Reserved: 1,
        "Reorder at": 4,
        "Unit cost": money(8500),
        Status: "In Stock",
      },
      {
        Part: "AGS battery · 60Ah",
        SKU: "BAT-AGS-060",
        "On hand": 8,
        Reserved: 1,
        "Reorder at": 3,
        "Unit cost": money(17500),
        Status: "In Stock",
      },
    ],
  },
  suppliers: {
    columns: ["Supplier", "Contact", "Category", "Phone", "Status"],
    action: "Add Supplier",
    description: "Reliable partners for every repair.",
    rows: [
      {
        Supplier: "Pak Auto Parts",
        Contact: "Imran Akhtar",
        Category: "Filters & brakes",
        Phone: "042 35761234",
        Status: "Active",
      },
      {
        Supplier: "Total Lubricants Lahore",
        Contact: "Waqas Javed",
        Category: "Oil & lubricants",
        Phone: "042 35871234",
        Status: "Active",
      },
    ],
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
    rows: [
      {
        Reference: "PO-0412",
        Supplier: "Pak Auto Parts",
        "Order date": "23 Oct 2024",
        "Expected arrival": "25 Oct 2024",
        Total: money(24000),
        Status: "Submitted",
      },
      {
        Reference: "PO-0413",
        Supplier: "Total Lubricants Lahore",
        "Order date": "24 Oct 2024",
        "Expected arrival": "26 Oct 2024",
        Total: money(65000),
        Status: "Draft",
      },
    ],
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
    rows: [
      {
        Offer: "A little care goes a long way",
        Discount: "15%",
        "Eligible service": "Oil & filter change",
        Redemptions: 1,
        Ends: "31 Oct 2024",
        Status: "Active",
      },
      {
        Offer: "Winter-ready checkup",
        Discount: money(1000),
        "Eligible service": "General inspection",
        Redemptions: 0,
        Ends: "30 Nov 2024",
        Status: "Scheduled",
      },
      {
        Offer: "Fresh start service",
        Discount: "10%",
        "Eligible service": "Periodic maintenance",
        Redemptions: 0,
        Ends: "30 Sep 2024",
        Status: "Expired",
      },
    ],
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
    rows: [
      {
        Reference: "RED-0821",
        Offer: "A little care goes a long way",
        Customer: "Ahmed Khan",
        Booking: "BK-1048",
        Discount: money(1275),
        Status: "Confirmed",
      },
    ],
  },
  expenses: {
    columns: [
      "Reference",
      "Description",
      "Category",
      "Date",
      "Amount",
      "Status",
    ],
    action: "Record Expense",
    description:
      "Recorded operating expenses, not a reconciled accounting ledger.",
    rows: [
      {
        Reference: "EXP-0121",
        Description: "Workshop electricity bill",
        Category: "Utilities",
        Date: "22 Oct 2024",
        Amount: money(18500),
        Status: "Recorded",
      },
      {
        Reference: "EXP-0122",
        Description: "Shop consumables",
        Category: "Supplies",
        Date: "23 Oct 2024",
        Amount: money(4200),
        Status: "Recorded",
      },
    ],
  },
}
