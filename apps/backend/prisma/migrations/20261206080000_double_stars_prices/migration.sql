-- Double the Telegram Stars (XTR) price of every credit package; credit amounts stay the same

UPDATE "CreditPackage" SET "starsPrice" = "starsPrice" * 2;
