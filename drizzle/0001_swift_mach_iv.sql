CREATE TABLE `portfolio_positions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`symbol` varchar(32) NOT NULL,
	`assetClass` varchar(32) NOT NULL DEFAULT 'equity',
	`quantity` decimal(20,8) NOT NULL,
	`costBasis` decimal(18,6) NOT NULL,
	`currency` varchar(8) NOT NULL DEFAULT 'USD',
	`openedAt` timestamp NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `portfolio_positions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `price_alerts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`symbol` varchar(32) NOT NULL,
	`direction` enum('above','below') NOT NULL,
	`threshold` decimal(18,6) NOT NULL,
	`isActive` int NOT NULL DEFAULT 1,
	`schedule_cron_task_uid` varchar(65),
	`lastTriggeredAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `price_alerts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `provider_cache` (
	`id` int AUTO_INCREMENT NOT NULL,
	`cacheKey` varchar(255) NOT NULL,
	`provider` varchar(64) NOT NULL,
	`payload` json NOT NULL,
	`expiresAt` timestamp NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `provider_cache_id` PRIMARY KEY(`id`),
	CONSTRAINT `provider_cache_cacheKey_unique` UNIQUE(`cacheKey`)
);
--> statement-breakpoint
CREATE TABLE `watchlist_items` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`symbol` varchar(32) NOT NULL,
	`assetClass` varchar(32) NOT NULL DEFAULT 'equity',
	`label` varchar(120),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `watchlist_items_id` PRIMARY KEY(`id`),
	CONSTRAINT `watchlist_user_symbol_uq` UNIQUE(`userId`,`symbol`)
);
--> statement-breakpoint
CREATE INDEX `positions_user_idx` ON `portfolio_positions` (`userId`);--> statement-breakpoint
CREATE INDEX `alerts_user_idx` ON `price_alerts` (`userId`);--> statement-breakpoint
CREATE INDEX `alerts_schedule_idx` ON `price_alerts` (`schedule_cron_task_uid`);--> statement-breakpoint
CREATE INDEX `provider_cache_expiry_idx` ON `provider_cache` (`expiresAt`);--> statement-breakpoint
CREATE INDEX `watchlist_user_idx` ON `watchlist_items` (`userId`);