CREATE TABLE IF NOT EXISTS portal_campaign_designs (
 id TEXT PRIMARY KEY REFERENCES portal_campaigns(id) ON DELETE CASCADE,
 display_kind TEXT NOT NULL CHECK(display_kind IN ('offer','banner','announcement')),
 theme TEXT NOT NULL CHECK(theme IN ('grove','sunrise','ocean','rose')),
 variant_id TEXT,
 revision TEXT NOT NULL,
 jpeg TEXT CHECK(length(jpeg)<=420000)
);
CREATE VIEW IF NOT EXISTS campaign_products AS
 SELECT v.id,p.name,v.sku,v.price_minor,v.attributes_json
 FROM product_variants v JOIN products p ON p.id=v.product_id
 LEFT JOIN categories c ON c.id=p.category_id
 WHERE v.is_active=1 AND v.price_minor>0 AND v.currency='INR' AND p.status='published'
 AND (p.category_id IS NULL OR c.is_active=1)
 AND (p.ownership_type='kpm' OR EXISTS(SELECT 1 FROM partner_profiles pp WHERE pp.id=p.partner_id AND pp.approval_status='approved'));
CREATE VIEW IF NOT EXISTS marketplace_campaigns AS
 SELECT c.id,c.title,c.description,COALESCE(d.display_kind,c.kind) kind,
 COALESCE(d.theme,'grove') theme,d.variant_id variantId,
 CASE WHEN d.jpeg IS NOT NULL THEN d.revision END imageRevision,c.rowid position
 FROM portal_campaigns c LEFT JOIN portal_campaign_designs d ON c.id=d.id
 WHERE c.status='published' AND (c.partner_id IS NULL OR EXISTS(
 SELECT 1 FROM partner_profiles p WHERE p.id=c.partner_id AND p.approval_status='approved'))
 AND (d.variant_id IS NULL OR EXISTS(SELECT 1 FROM campaign_products WHERE id=d.variant_id));
