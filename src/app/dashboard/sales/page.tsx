import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { PosWorkspace } from "@/components/workspace/pos-workspace";
import { getWorkspaceAccess, getAccessibleBranches } from "@/lib/workspace/access";

export default async function SalesPage() {
  const access = await getWorkspaceAccess();
  if (!access) redirect("/login");

  const { data: business } = await access.db.from("businesses").select("name").eq("id", access.businessId).maybeSingle();
  const branches = await getAccessibleBranches(access);
  const cookieStore = await cookies();
  const requestedBranchId = cookieStore.get("waypoint_branch_id")?.value || "";
  const selectedBranch =
    branches.find((branch: any) => branch.id === requestedBranchId) ||
    (branches.length === 1 ? branches[0] : null);

  const [productsResult, customersResult, salesResult] = selectedBranch
    ? await Promise.all([
        access.db
          .from("products")
          .select("id,name,sku,barcode,selling_price,unit_cost")
          .eq("business_id", access.businessId)
          .eq("status", "active")
          .order("name")
          .limit(1000),
        access.db
          .from("customers")
          .select("id,name")
          .eq("business_id", access.businessId)
          .eq("status", "active")
          .order("name")
          .limit(500),
        access.db
          .from("sales")
          .select("id,external_reference,transaction_date,total_amount,payment_method,status")
          .eq("business_id", access.businessId)
          .eq("branch_id", selectedBranch.id)
          .order("transaction_date", { ascending: false })
          .limit(30),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];

  const products = productsResult.data || [];
  let sellable: any[] = [];
  if (selectedBranch && products.length) {
    const { data: stock } = await access.db
      .from("inventory_records")
      .select("product_id,quantity_on_hand,reorder_level")
      .eq("business_id", access.businessId)
      .eq("branch_id", selectedBranch.id)
      .gt("quantity_on_hand", 0)
      .limit(2000);
    const stockByProduct = new Map((stock || []).map((row: any) => [row.product_id, row]));
    sellable = products.flatMap((product: any) => {
      const row: any = stockByProduct.get(product.id);
      if (!row || Number(row.quantity_on_hand) <= 0) return [];
      return [{
        ...product,
        quantity_on_hand: Number(row.quantity_on_hand),
        reorder_level: Number(row.reorder_level || 0),
      }];
    });
  }

  return (
    <PosWorkspace
      products={sellable}
      catalogProductCount={products.length}
      customers={customersResult.data || []}
      sales={salesResult.data || []}
      branchName={selectedBranch?.name || ""}
      branchId={selectedBranch?.id || ""}
      branchOptions={branches.map((branch: any) => ({ id: branch.id, name: branch.name }))}
      requiresBranchSelection={!selectedBranch}
      businessName={business?.name || "Business"}
      businessAddress=""
    />
  );
}
