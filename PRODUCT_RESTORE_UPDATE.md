# Product Restore / Unarchive Update

The Inventory product catalog now provides a Restore action for archived products.

## How to use
1. Open Inventory & products.
2. Set the product filter to **Archived**.
3. Find the product and click the green circular-arrow action at the right side of its row (hover text: **Restore product**).
4. Confirm the action. The product status is changed back to `active`.

Restoring a product does not create, receive, or alter inventory quantities. Existing stock movements and balances remain unchanged. The existing archive action remains available for active products.

No database migration is required. The existing workspace PATCH endpoint already supports updating a product's `status` within the active business workspace.
