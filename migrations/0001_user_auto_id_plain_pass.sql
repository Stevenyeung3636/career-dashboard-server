-- Destructive: replaces users schema + fixes dependent FK column types so you can seed users manually.
-- Drops all rows in job_applications, companies, and users.

DROP TABLE IF EXISTS job_applications;
DROP TABLE IF EXISTS companies;
DROP TABLE IF EXISTS users;

CREATE TABLE `users` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  `email` TEXT NOT NULL,
  `pass` TEXT NOT NULL,
  `display_name` TEXT,
  `created_at` TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);

CREATE TABLE `companies` (
  `id` TEXT PRIMARY KEY NOT NULL,
  `user_id` INTEGER NOT NULL,
  `name` TEXT NOT NULL,
  `careers_url` TEXT,
  `created_at` TEXT NOT NULL,
  `updated_at` TEXT NOT NULL,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);

CREATE INDEX `companies_user_id_idx` ON `companies` (`user_id`);

CREATE TABLE `job_applications` (
  `id` TEXT PRIMARY KEY NOT NULL,
  `user_id` INTEGER NOT NULL,
  `company_id` TEXT,
  `company_name` TEXT,
  `job_title` TEXT NOT NULL,
  `status` TEXT NOT NULL,
  `date_added` TEXT NOT NULL,
  `created_at` TEXT NOT NULL,
  `updated_at` TEXT NOT NULL,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
  FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE set null
);

CREATE INDEX `job_applications_user_id_idx` ON `job_applications` (`user_id`);
CREATE INDEX `job_applications_user_id_status_idx` ON `job_applications` (`user_id`,`status`);
CREATE INDEX `job_applications_company_id_idx` ON `job_applications` (`company_id`);
