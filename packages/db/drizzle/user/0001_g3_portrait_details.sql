CREATE TABLE `portraits` (
	`character_id` text PRIMARY KEY NOT NULL,
	`png` blob NOT NULL,
	`border` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`character_id`) REFERENCES `characters`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "portraits_border_check" CHECK("portraits"."border" in ('#263751', '#8C3528'))
);
--> statement-breakpoint
ALTER TABLE `characters` ADD `details_json` text DEFAULT '{}' NOT NULL;