ALTER TABLE instagram_private_replies
ADD COLUMN public_reply_sent INTEGER CHECK (public_reply_sent IN (0, 1));
