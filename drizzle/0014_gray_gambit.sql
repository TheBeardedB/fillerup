DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM "garage_members" m JOIN "garages" g ON g."id" = m."garage_id" WHERE m."user_id" <> g."created_by") THEN
  RAISE EXCEPTION 'garage_members that are not owners: resolve before migrating';
 END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 CREATE TYPE "public"."garage_access_level" AS ENUM('view', 'log', 'manage');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "garage_access" (
	"garage_id" integer NOT NULL,
	"user_id" integer NOT NULL,
	"level" "garage_access_level" NOT NULL,
	"granted_by" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "garage_access_garage_id_user_id_pk" PRIMARY KEY("garage_id","user_id")
);
--> statement-breakpoint
DROP TABLE "garage_members";--> statement-breakpoint
ALTER TABLE "garages" RENAME COLUMN "created_by" TO "owner_id";--> statement-breakpoint
ALTER TABLE "garages" DROP CONSTRAINT "garages_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "fillups" ADD COLUMN "created_by" integer;--> statement-breakpoint
ALTER TABLE "maintenance" ADD COLUMN "created_by" integer;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "garage_access" ADD CONSTRAINT "garage_access_garage_id_garages_id_fk" FOREIGN KEY ("garage_id") REFERENCES "public"."garages"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "garage_access" ADD CONSTRAINT "garage_access_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "garage_access" ADD CONSTRAINT "garage_access_granted_by_users_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "fillups" ADD CONSTRAINT "fillups_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "garages" ADD CONSTRAINT "garages_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "maintenance" ADD CONSTRAINT "maintenance_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
ALTER TABLE "garages" ADD CONSTRAINT "garages_owner_id_unique" UNIQUE("owner_id");