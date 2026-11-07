CREATE TABLE `characters` (
	`id` text PRIMARY KEY NOT NULL,
	`status` text NOT NULL,
	`build_version` text NOT NULL,
	`build_json` text NOT NULL,
	`name` text NOT NULL,
	`level` integer NOT NULL,
	`race_id` text,
	`subrace_id` text,
	`class_id` text,
	`background_id` text,
	`catalog_version` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`finalized_at` text,
	CONSTRAINT "characters_status_check" CHECK("characters"."status" in ('draft', 'final'))
);
--> statement-breakpoint
CREATE INDEX `characters_updated_idx` ON `characters` (`updated_at`);