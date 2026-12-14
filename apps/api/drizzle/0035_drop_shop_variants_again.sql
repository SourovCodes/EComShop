-- Nothing to do. This once dropped the shops' header and footer variants,
-- but the release before it still names both columns in its schema (every
-- read of a shop lists them), so the server still running during this
-- deploy would fail. This release stops naming them; 0037 drops them one
-- release later. They have defaults, so new shops are still created.
SELECT 1;
