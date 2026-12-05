CREATE TABLE `account` (
	`id` text PRIMARY KEY,
	`provider_id` text NOT NULL,
	`account_id` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`password` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_account_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `build_records` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`user_id` text,
	`server_url` text NOT NULL,
	`home_page_url` text NOT NULL,
	`app_name` text DEFAULT 'Fason' NOT NULL,
	`status` text DEFAULT 'started',
	`storage_path` text,
	`file_size` integer DEFAULT 0,
	`sha256` text,
	`error` text,
	`created_at` integer NOT NULL,
	`completed_at` integer,
	CONSTRAINT `fk_build_records_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `call_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`client_id` text NOT NULL,
	`call_id` integer,
	`number` text DEFAULT '' NOT NULL,
	`name` text DEFAULT '' NOT NULL,
	`duration` text DEFAULT '0' NOT NULL,
	`type` integer DEFAULT -1 NOT NULL,
	`country_iso` text,
	`phone_account_id` text,
	`date` integer NOT NULL,
	CONSTRAINT `fk_call_log_client_id_clients_id_fk` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `client_files` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`client_id` text NOT NULL,
	`file_type` text NOT NULL,
	`original_name` text NOT NULL,
	`mime_type` text,
	`storage_path` text NOT NULL,
	`file_size` integer DEFAULT 0,
	`sha256` text,
	`duration_ms` integer,
	`width` integer,
	`height` integer,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_client_files_client_id_clients_id_fk` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `clients` (
	`id` text PRIMARY KEY,
	`owner_id` text,
	`ip` text DEFAULT '',
	`country` text,
	`city` text,
	`timezone` text,
	`first_seen` integer NOT NULL,
	`last_seen` integer NOT NULL,
	`online` integer DEFAULT false,
	`reconnect_count` integer DEFAULT 0,
	`device_model` text,
	`device_brand` text,
	`device_version` text,
	`fason_hidden` integer DEFAULT false,
	`camera_permission` integer DEFAULT false,
	`current_path` text DEFAULT '',
	`gps_interval` integer DEFAULT 0,
	CONSTRAINT `fk_clients_owner_id_user_id_fk` FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE TABLE `clipboard_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`client_id` text NOT NULL,
	`text` text NOT NULL,
	`length` integer DEFAULT 0 NOT NULL,
	`label` text,
	`mime_type` text,
	`timestamp` integer NOT NULL,
	CONSTRAINT `fk_clipboard_events_client_id_clients_id_fk` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `commands` (
	`id` text PRIMARY KEY,
	`client_id` text NOT NULL,
	`type` text NOT NULL,
	`action` text,
	`params` text DEFAULT '{}',
	`envelope` text,
	`status` text DEFAULT 'queued' NOT NULL,
	`sent_at` integer NOT NULL,
	`delivered_at` integer,
	`responded_at` integer,
	`response_summary` text,
	CONSTRAINT `fk_commands_client_id_clients_id_fk` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `contacts` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`client_id` text NOT NULL,
	`contact_id` integer,
	`contact_type` integer,
	`name` text DEFAULT '' NOT NULL,
	`number` text DEFAULT '' NOT NULL,
	`email` text,
	`photo_uri` text,
	`numbers` text DEFAULT '[]' NOT NULL,
	`emails` text DEFAULT '[]' NOT NULL,
	CONSTRAINT `fk_contacts_client_id_clients_id_fk` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `device_state` (
	`client_id` text NOT NULL,
	`state_key` text NOT NULL,
	`value` text NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `device_state_pk` PRIMARY KEY(`client_id`, `state_key`),
	CONSTRAINT `fk_device_state_client_id_clients_id_fk` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `jwt_secret` (
	`id` integer PRIMARY KEY,
	`secret` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `keystrokes` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`client_id` text NOT NULL,
	`package_name` text DEFAULT '' NOT NULL,
	`key_text` text DEFAULT '' NOT NULL,
	`is_password` integer DEFAULT false NOT NULL,
	`event_type` text DEFAULT '' NOT NULL,
	`ts` integer NOT NULL,
	`input_type` integer,
	`view_id` text,
	CONSTRAINT `fk_keystrokes_client_id_clients_id_fk` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `locations` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`client_id` text NOT NULL,
	`latitude` real NOT NULL,
	`longitude` real NOT NULL,
	`accuracy` real,
	`speed` real,
	`provider` text,
	`altitude` real,
	`bearing` real,
	`is_mock` integer,
	`fix_time` integer NOT NULL,
	CONSTRAINT `fk_locations_client_id_clients_id_fk` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `login_attempts` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`ip` text NOT NULL,
	`identifier` text DEFAULT '' NOT NULL,
	`attempted_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `logs` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`type` text DEFAULT 'INFO' NOT NULL,
	`category` text DEFAULT 'SYSTEM' NOT NULL,
	`message` text NOT NULL,
	`details` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `messages` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`client_id` text NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`body` text DEFAULT '' NOT NULL,
	`type` integer DEFAULT 1 NOT NULL,
	`read` text DEFAULT '0',
	`seen` text,
	`thread_id` integer,
	`person` text,
	`protocol` text,
	`device_message_id` integer,
	`date` integer NOT NULL,
	CONSTRAINT `fk_messages_client_id_clients_id_fk` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`client_id` text NOT NULL,
	`package_name` text DEFAULT '' NOT NULL,
	`notif_key` text DEFAULT '' NOT NULL,
	`tag` text DEFAULT '' NOT NULL,
	`app_name` text,
	`title` text,
	`content` text,
	`post_time` text,
	`ongoing` integer,
	`clearable` integer,
	`category` text,
	`initial` integer,
	`actions` text,
	`timestamp` integer NOT NULL,
	CONSTRAINT `fk_notifications_client_id_clients_id_fk` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `payment_methods` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`name` text NOT NULL,
	`currency` text NOT NULL,
	`network` text NOT NULL,
	`wallet_address` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `payment_requests` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`user_id` text NOT NULL,
	`method_id` integer,
	`method_name` text DEFAULT '' NOT NULL,
	`currency` text NOT NULL,
	`network` text NOT NULL,
	`amount` text NOT NULL,
	`txid` text NOT NULL,
	`screenshot_path` text,
	`screenshot_name` text,
	`screenshot_mime` text,
	`period_days` integer DEFAULT 30 NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`admin_note` text,
	`reject_reason` text,
	`reviewed_by` text,
	`reviewed_by_name` text,
	`reviewed_at` integer,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_payment_requests_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_payment_requests_method_id_payment_methods_id_fk` FOREIGN KEY (`method_id`) REFERENCES `payment_methods`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE TABLE `permission_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`client_id` text NOT NULL,
	`summary` text DEFAULT '' NOT NULL,
	`changes` text DEFAULT '[]' NOT NULL,
	`timestamp` integer NOT NULL,
	CONSTRAINT `fk_permission_events_client_id_clients_id_fk` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY,
	`user_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	`token` text NOT NULL UNIQUE,
	`ip_address` text,
	`user_agent` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`impersonated_by` text,
	CONSTRAINT `fk_session_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY,
	`value` text NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `subscription_settings` (
	`id` integer PRIMARY KEY,
	`enabled` integer DEFAULT false NOT NULL,
	`monthly_price_cents` integer DEFAULT 200 NOT NULL,
	`period_days` integer DEFAULT 30 NOT NULL,
	`trial_enabled` integer DEFAULT true NOT NULL,
	`trial_days` integer DEFAULT 1 NOT NULL,
	`payment_instructions` text DEFAULT '' NOT NULL,
	`updated_by` text,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `subscriptions` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`user_id` text NOT NULL UNIQUE,
	`trial_started_at` integer,
	`trial_expires_at` integer,
	`period_start` integer,
	`period_end` integer,
	`exempt` integer DEFAULT false NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_subscriptions_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `telegram_links` (
	`id` text PRIMARY KEY,
	`user_id` text NOT NULL,
	`chat_id` text NOT NULL,
	`telegram_username` text,
	`push_enabled` integer DEFAULT false,
	`linked_at` integer NOT NULL,
	`last_active_at` integer NOT NULL,
	`session_expires_at` integer NOT NULL,
	CONSTRAINT `fk_telegram_links_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `unlock_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`client_id` text NOT NULL,
	`action` text DEFAULT '' NOT NULL,
	`outcome` text DEFAULT '' NOT NULL,
	`message` text DEFAULT '' NOT NULL,
	`locked` integer DEFAULT false NOT NULL,
	`timestamp` integer NOT NULL,
	CONSTRAINT `fk_unlock_events_client_id_clients_id_fk` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY,
	`email` text NOT NULL UNIQUE,
	`email_verified` integer DEFAULT false NOT NULL,
	`name` text NOT NULL,
	`image` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`role` text DEFAULT 'user' NOT NULL,
	`banned` integer DEFAULT false,
	`ban_reason` text,
	`ban_expires` integer,
	`username` text DEFAULT '' NOT NULL,
	`permissions` text DEFAULT '[]' NOT NULL,
	`is_default` integer DEFAULT 0,
	`last_login` integer,
	`device_secret` text,
	`valid_until` integer
);
--> statement-breakpoint
CREATE TABLE `user_notifications` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`user_id` text NOT NULL,
	`title` text NOT NULL,
	`message` text NOT NULL,
	`read` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_user_notifications_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`identifier` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_build_records_user` ON `build_records` (`user_id`,`status`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_call_log_dedup` ON `call_log` (`client_id`,`call_id`);--> statement-breakpoint
CREATE INDEX `idx_call_log_recent` ON `call_log` (`client_id`,`date`);--> statement-breakpoint
CREATE INDEX `idx_client_files_client` ON `client_files` (`client_id`,`file_type`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_client_files_sha` ON `client_files` (`client_id`,`sha256`);--> statement-breakpoint
CREATE INDEX `idx_clients_owner` ON `clients` (`owner_id`);--> statement-breakpoint
CREATE INDEX `idx_clients_presence` ON `clients` (`online`,`last_seen`);--> statement-breakpoint
CREATE INDEX `idx_clipboard_recent` ON `clipboard_events` (`client_id`,`id`);--> statement-breakpoint
CREATE INDEX `idx_commands_queue` ON `commands` (`client_id`,`status`,`sent_at`);--> statement-breakpoint
CREATE INDEX `idx_commands_sent_at` ON `commands` (`sent_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_contacts_dedup` ON `contacts` (`client_id`,`contact_id`);--> statement-breakpoint
CREATE INDEX `idx_contacts_name` ON `contacts` (`client_id`,`name`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_keystrokes_dedup` ON `keystrokes` (`client_id`,`ts`,`package_name`,`event_type`,`key_text`);--> statement-breakpoint
CREATE INDEX `idx_keystrokes_recent` ON `keystrokes` (`client_id`,`ts`);--> statement-breakpoint
CREATE INDEX `idx_locations_recent` ON `locations` (`client_id`,`id`);--> statement-breakpoint
CREATE INDEX `idx_login_attempts_identifier` ON `login_attempts` (`identifier`,`attempted_at`);--> statement-breakpoint
CREATE INDEX `idx_logs_type` ON `logs` (`type`);--> statement-breakpoint
CREATE INDEX `idx_logs_category` ON `logs` (`category`);--> statement-breakpoint
CREATE INDEX `idx_logs_created_at` ON `logs` (`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_messages_dedup` ON `messages` (`client_id`,`address`,`body`,`date`);--> statement-breakpoint
CREATE INDEX `idx_messages_recent` ON `messages` (`client_id`,`date`);--> statement-breakpoint
CREATE INDEX `idx_messages_thread` ON `messages` (`client_id`,`thread_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_notifications_dedup` ON `notifications` (`client_id`,`package_name`,`notif_key`,`tag`);--> statement-breakpoint
CREATE INDEX `idx_notifications_recent` ON `notifications` (`client_id`,`id`);--> statement-breakpoint
CREATE INDEX `idx_payment_methods_sort` ON `payment_methods` (`sort_order`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_payment_requests_txid` ON `payment_requests` (`txid`);--> statement-breakpoint
CREATE INDEX `idx_payment_requests_status` ON `payment_requests` (`status`);--> statement-breakpoint
CREATE INDEX `idx_payment_requests_user` ON `payment_requests` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_payment_requests_created_at` ON `payment_requests` (`created_at`);--> statement-breakpoint
CREATE INDEX `idx_permission_events_recent` ON `permission_events` (`client_id`,`id`);--> statement-breakpoint
CREATE INDEX `idx_telegram_links_user` ON `telegram_links` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `telegram_links_chat_id_unique` ON `telegram_links` (`chat_id`);--> statement-breakpoint
CREATE INDEX `idx_unlock_recent` ON `unlock_events` (`client_id`,`id`);--> statement-breakpoint
CREATE INDEX `idx_user_notifications_user` ON `user_notifications` (`user_id`,`read`);