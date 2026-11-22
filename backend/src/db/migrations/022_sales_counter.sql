-- Standard Cashiers can sell at catalog price. Price overrides are granted separately.
INSERT INTO role_permissions (role_id, resource, can_create)
SELECT id, 'counter_sales', true FROM roles WHERE code = 'cashier'
ON CONFLICT (role_id, resource) DO UPDATE SET can_create = true;

ALTER TABLE parts ADD COLUMN barcode TEXT;
CREATE UNIQUE INDEX parts_dealership_barcode ON parts (dealership_id, barcode) WHERE barcode IS NOT NULL;
