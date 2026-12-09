import sqlite3
c = sqlite3.connect(r"c:\Users\ThinkPad\Desktop\Nv_bechanged\bricodari-price-intelligence\backend\bricodari.db")
c.row_factory = sqlite3.Row
rows = c.execute(
    """
    SELECT id, woo_id, parent_woo_id, name, is_variation, permalink, category
    FROM products
    WHERE name LIKE '%1m50%' OR name LIKE '%200MM%' OR permalink LIKE '%flexible-de-douche%'
    LIMIT 15
    """
).fetchall()
for r in rows:
    print(dict(r))
print("--- parent ---")
parents = c.execute(
    "SELECT woo_id, name, permalink FROM products WHERE woo_id IN (SELECT parent_woo_id FROM products WHERE name LIKE '%1m50%' AND parent_woo_id IS NOT NULL)"
).fetchall()
for r in parents:
    print(dict(r))
