-- The address of the picture shown next to a doctor. Without one, the website shows initials.
ALTER TABLE "doctors" ADD COLUMN "photo_url" TEXT;
