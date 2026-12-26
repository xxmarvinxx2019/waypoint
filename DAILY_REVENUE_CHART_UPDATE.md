# Daily Revenue Trend chart update

Updated the Business Intelligence Daily Revenue Trend visualization.

## Changes
- Replaced manually styled percentage-height bars with a responsive Recharts BarChart.
- Uses actual numeric revenue values on a labelled currency axis.
- Includes all 30 calendar days, including zero-sales days.
- Adds date-aware tooltips with exact PHP/selected-currency amounts.
- Adds active sales-day count, average revenue on sales days, and peak day.
- Keeps a linear scale so outlier days are not visually hidden or misrepresented.
- Adds explanatory note that unusually large days are not capped.

## Files
- `src/components/workspace/daily-revenue-chart.tsx` (new)
- `src/app/dashboard/intelligence/page.tsx` (updated)

No database schema or query permissions were changed.
