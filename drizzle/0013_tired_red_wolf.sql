DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM "vehicles" WHERE "user_id" IS NULL) THEN
  RAISE EXCEPTION 'vehicles without user_id: assign them before migrating';
 END IF;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "garage_members" (
	"user_id" integer PRIMARY KEY NOT NULL,
	"garage_id" integer NOT NULL,
	"joined_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "garages" (
	"id" serial PRIMARY KEY NOT NULL,
	"created_by" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "vehicles" DROP CONSTRAINT "vehicles_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "vehicles" ALTER COLUMN "user_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "active_vehicle_id" integer;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "garage_id" integer;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "garage_members" ADD CONSTRAINT "garage_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "garage_members" ADD CONSTRAINT "garage_members_garage_id_garages_id_fk" FOREIGN KEY ("garage_id") REFERENCES "public"."garages"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "garages" ADD CONSTRAINT "garages_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "users" ADD CONSTRAINT "users_active_vehicle_id_vehicles_id_fk" FOREIGN KEY ("active_vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_garage_id_garages_id_fk" FOREIGN KEY ("garage_id") REFERENCES "public"."garages"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
INSERT INTO "garages" ("created_by") SELECT "id" FROM "users" ORDER BY "id";--> statement-breakpoint
INSERT INTO "garage_members" ("user_id", "garage_id") SELECT "created_by", "id" FROM "garages";--> statement-breakpoint
UPDATE "vehicles" SET "garage_id" = m."garage_id" FROM "garage_members" m WHERE m."user_id" = "vehicles"."user_id";--> statement-breakpoint
UPDATE "users" SET "active_vehicle_id" = (
 SELECT min(v."id") FROM "vehicles" v WHERE v."user_id" = "users"."id" AND v."is_active"
);--> statement-breakpoint
ALTER TABLE "vehicles" ALTER COLUMN "garage_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicles" DROP COLUMN IF EXISTS "is_active";