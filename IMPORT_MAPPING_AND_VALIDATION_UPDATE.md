# Import mapping and data checks update

This update improves the existing Excel/CSV import flow without changing the supported import types or removing manual entry.

## Column naming flexibility

Waypoint now normalizes headers (case, spaces, underscores, hyphens and accents) and suggests mappings from common alternate names. Examples:
- Product: `Product Name`, `Item Description`, `Item`, `สินค้า` -> product name
- SKU: `Product Code`, `Item Code`, `Barcode` -> SKU
- Selling price: `SRP`, `Retail Price`, `Sale Price` -> selling price
- Cost: `Purchase Price`, `Buying Price`, `Capital` -> unit cost
- Sales date: `Date`, `Sold At`, `Order Date`, `Invoice Date` -> transaction date
- Sales total: `Grand Total`, `Revenue`, `Amount Paid`, `ยอดขาย` -> total amount
- Expense: `Particulars`, `Expense Type`, `Paid Amount` -> expense description/category/amount
- Customer: `Full Name`, `Client Name`, `Mobile Number`, `Email Address` -> customer fields

Suggestions are editable before import. Ambiguous columns must be reviewed by the user.

## Data quality checks

The import review screen has a Check data action. It checks required mappings, duplicate destination mappings, missing required values, numeric amounts/costs/prices, recognizable dates, email format, and duplicate SKU/reference values within the uploaded file. It displays row and field-level issues before import.

The API independently validates product numeric values and customer email formats, and rejects repeated SKU/reference values within the same uploaded file. Invalid rows are recorded in `data_import_errors`; valid rows can still be imported and the import result reports failures.

## Scope and limitations

- This is not AI-based semantic matching. It uses a maintained alias dictionary plus normalized exact matching. Users can correct suggestions.
- Duplicate checking currently detects repeats inside the uploaded file. It does not guarantee matching duplicates already stored in the business database.
- Importing sales remains transaction-summary import; it does not import sale line items or deduct inventory.
- Product import remains catalog import; it does not set opening stock.
- Supported upload formats remain `.xlsx`, `.xls`, and `.csv`.
