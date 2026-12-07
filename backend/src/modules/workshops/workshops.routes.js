import { Router } from 'express';
import { query } from '../../shared/db.js';
import { DEFAULT_WORKSHOP_ID } from '../../middleware/auth.js';

const router = Router();

// GET /api/workshop
router.get('/workshop', async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT id, name, address, city, phone, email, timezone, currency_code, operating_hours
       FROM workshops WHERE id = $1`,
      [workshopId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Workshop not found' });
    }

    const ws = rows[0];
    res.json({
      id: ws.id,
      name: ws.name,
      address: ws.address,
      city: ws.city,
      phone: ws.phone,
      email: ws.email,
      timezone: ws.timezone,
      currency: ws.currency_code,
      operatingHours: ws.operating_hours,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/overview
router.get('/overview', async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const date = req.query.date || new Date().toISOString().split('T')[0];

    // 1. Bookings metrics
    const { rows: bookingRows } = await query(
      `SELECT 
         COUNT(*) as total,
         COUNT(*) FILTER (WHERE status = 'pending') as pending,
         COUNT(*) FILTER (WHERE status = 'confirmed') as confirmed
       FROM bookings 
       WHERE workshop_id = $1 
         AND scheduled_at::date = $2::date`,
      [workshopId, date]
    );

    // 2. Work order metrics
    const { rows: woRows } = await query(
      `SELECT 
         COUNT(*) as in_workshop,
         COUNT(*) FILTER (WHERE status NOT IN ('delivered', 'ready_for_pickup')) as active,
         COUNT(*) FILTER (WHERE status = 'awaiting_approval') as awaiting_approval
       FROM work_orders 
       WHERE workshop_id = $1 AND status != 'delivered'`,
      [workshopId]
    );

    // 3. Financial receivables (Formula: sum of issued invoice totals excluding Draft and Void minus sum of recorded payments)
    const canViewFinancials = req.membership?.isSuper || 
                              req.membership?.isPlatformAdmin ||
                              req.membership?.roleCode === 'accounts_manager' ||
                              req.membership?.role === 'accounts_manager' ||
                              req.membership?.actions?.invoices?.view === true || 
                              req.membership?.actions?.reports?.view === true;
    let outstandingBalance = 0;
    if (canViewFinancials) {
      const { rows: finRows } = await query(
        `SELECT 
           COALESCE(SUM(CASE WHEN status NOT IN ('draft', 'voided') THEN total ELSE 0 END), 0) as total_invoiced,
           COALESCE(SUM(amount_paid), 0) as total_collected,
           COALESCE(SUM(CASE WHEN status NOT IN ('draft', 'voided') THEN total - amount_paid ELSE 0 END), 0) as balance_due
         FROM invoices 
         WHERE workshop_id = $1`,
        [workshopId]
      );
      outstandingBalance = Math.max(0, Number(finRows[0]?.balance_due || 0));
    }

    // 4. Technicians and active job counts
    const { rows: techRows } = await query(
      `SELECT 
         u.id, 
         u.full_name as name, 
         COALESCE(ep.specialty, 'General technician') as specialty,
         COUNT(wo.id) FILTER (WHERE wo.status NOT IN ('delivered', 'ready_for_pickup')) as active_jobs
       FROM users u
       JOIN workshop_memberships m ON m.user_id = u.id AND m.workshop_id = $1
       LEFT JOIN employee_profiles ep ON ep.user_id = u.id AND ep.workshop_id = $1
       LEFT JOIN work_orders wo ON wo.technician_id = u.id AND wo.workshop_id = $1
       WHERE m.role IN ('technician', 'lead_technician') AND m.is_active = true
       GROUP BY u.id, u.full_name, ep.specialty
       ORDER BY u.full_name`,
      [workshopId]
    );

    const metrics = {
      todayBookings: parseInt(bookingRows[0]?.total || 0, 10),
      pendingBookings: parseInt(bookingRows[0]?.pending || 0, 10),
      vehiclesInWorkshop: parseInt(woRows[0]?.in_workshop || 0, 10),
      activeWorkOrders: parseInt(woRows[0]?.active || 0, 10),
      awaitingApproval: parseInt(woRows[0]?.awaiting_approval || 0, 10),
      outstandingBalance,
    };

    res.json({
      date,
      metrics,
      technicians: techRows.map(t => ({
        id: t.id,
        name: t.name,
        specialty: t.specialty,
        activeJobs: parseInt(t.active_jobs || 0, 10),
      })),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
