-- Migration 005 (UP) — Phase 5 Gamification (Achievements)
CREATE TABLE IF NOT EXISTS user_achievements (
  user_id VARCHAR(64) NOT NULL,
  achievement_code VARCHAR(40) NOT NULL,
  title VARCHAR(100) NOT NULL,
  unlocked_at VARCHAR(40) NOT NULL,
  PRIMARY KEY (user_id, achievement_code),
  CONSTRAINT fk_ua_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO schema_migrations (version, description)
VALUES ('005_phase5_gamification', 'Phase 5: User Achievements & Boss Exam Milestones')
ON DUPLICATE KEY UPDATE description = VALUES(description);
