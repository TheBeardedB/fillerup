ALTER TABLE "accounts" ADD COLUMN "image" varchar(1024);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "avatar_account_id" integer;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "users" ADD CONSTRAINT "users_avatar_account_id_accounts_id_fk" FOREIGN KEY ("avatar_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
