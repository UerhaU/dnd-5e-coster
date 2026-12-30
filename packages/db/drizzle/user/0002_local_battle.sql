CREATE TABLE `battle_steps` (
	`revision` integer PRIMARY KEY NOT NULL,
	`request_id` text NOT NULL,
	`command` text NOT NULL,
	`state` text NOT NULL,
	`undo` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `battle_steps_request_id_unique` ON `battle_steps` (`request_id`);