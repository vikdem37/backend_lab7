CREATE TABLE items (
  id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name        VARCHAR(100)  NOT NULL CHECK (btrim(name) <> ''),
  description VARCHAR(1000) NOT NULL DEFAULT '',
  photo_file  VARCHAR(64)   UNIQUE,
  photo_type  VARCHAR(16)   CHECK (photo_type IN ('image/jpeg', 'image/png', 'image/webp')),
  created_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
  -- avoiding photos becoming too powerful and achieving superposition
  CONSTRAINT items_photo_complete CHECK ((photo_file IS NULL) = (photo_type IS NULL))
);