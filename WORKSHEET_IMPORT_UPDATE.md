# Excel workbook worksheet import update

- Excel uploads now enumerate every worksheet tab in the workbook instead of reading only the first tab.
- Each worksheet is independently inspected for a likely header row (within the first 12 rows), then classified using its tab name and column headings.
- Supported worksheet types are Sales, Products, Expenses, and Customers. Users can switch tabs, review each sheet's detected rows, adjust suggested field mappings, run the existing data-quality checks, and import one worksheet at a time.
- Supplier/vendor tabs are detected and explicitly marked unsupported because the current import API does not yet implement supplier imports. They are not silently imported as another data type.
- Product imports now map the optional Barcode column into `products.barcode`.
- Import source history records include the selected worksheet name.
- CSV behavior remains single-dataset import; existing validation and import-history flow remain in place.

The app still needs the existing Supabase schema and migration `20261218_waypoint_barcode_and_subscription_reminders.sql` applied for barcode storage. Full Next.js build was not run in this environment because dependencies are not installed.
