CREATE TABLE IF NOT EXISTS portal_campaign_schedule (
 id TEXT PRIMARY KEY REFERENCES portal_campaigns(id) ON DELETE CASCADE,
 start_date TEXT,
 end_date TEXT,
 CHECK(start_date IS NULL OR end_date IS NULL OR start_date<=end_date)
);
-- Both boundaries are inclusive calendar days in India.
CREATE VIEW IF NOT EXISTS scheduled_marketplace_campaigns AS
 SELECT m.*,s.start_date startDate,s.end_date endDate
 FROM marketplace_campaigns m LEFT JOIN portal_campaign_schedule s ON s.id=m.id
 WHERE (s.start_date IS NULL OR s.start_date<=date('now','+330 minutes'))
 AND (s.end_date IS NULL OR s.end_date>=date('now','+330 minutes'));
