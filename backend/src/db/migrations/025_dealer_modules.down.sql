-- Migration 025: Rollback Phase 3 Dealer Modules
-- Direction: DOWN

DELETE FROM platform_pages WHERE key IN ('sales.leads', 'sales.stock', 'sales.bookings', 'sales.refunds', 'sales.deliveries', 'sales.reports');
UPDATE platform_modules SET is_implemented = FALSE WHERE key IN ('sales_crm', 'showroom_stock', 'sales_bookings', 'sales_refunds', 'sales_delivery', 'sales_reports');

DROP TABLE IF EXISTS vehicle_deliveries;
DROP TABLE IF EXISTS vehicle_booking_refunds;
DROP TABLE IF EXISTS vehicle_sales_bookings;
DROP TABLE IF EXISTS showroom_vehicles;
DROP TABLE IF EXISTS sales_leads;
