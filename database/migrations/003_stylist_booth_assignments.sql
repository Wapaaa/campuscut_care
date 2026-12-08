USE campuscut_care;

CREATE TABLE IF NOT EXISTS stylist_booths (
  stylist_id INT NOT NULL,
  booth_id INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (stylist_id),
  UNIQUE KEY uq_stylist_booths_booth (booth_id),
  CONSTRAINT fk_stylist_booths_user
    FOREIGN KEY (stylist_id) REFERENCES users (user_id),
  CONSTRAINT fk_stylist_booths_booth
    FOREIGN KEY (booth_id) REFERENCES booths (id)
) ENGINE=InnoDB;

INSERT INTO popup_booths (
  booth_id,
  booth_name,
  location_description,
  coordinates,
  status
)
SELECT
  b.id,
  b.name,
  b.address,
  b.location,
  'ACTIVE'
FROM booths b
WHERE b.id = 3
  AND b.is_active = 1
ON DUPLICATE KEY UPDATE status = 'ACTIVE';
