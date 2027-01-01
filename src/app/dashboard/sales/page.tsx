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

  const [stockResult, customersResult, salesResult, catalogCountResult] = selectedBranch
    ? await Promise.all([
        access.db
          .from("inventory_records")
          .select("product_id,quantity_on_hand,reorder_level", { count: "exact" })
          .eq("business_id", access.businessId)
          .eq("branch_id", selectedBranch.id)
          .gt("quantity_on_hand", 0)
          .order("product_id")
          .range(0, 23),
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
        access.db
          .from("products")
          .select("id", { count: "exact", head: true })
          .eq("business_id", access.businessId)
          .eq("status", "active"),
      ])
    : [{ data: [], count: 0 }, { data: [] }, { data: [] }, { count: 0 }];

  const stockRows = stockResult.data || [];
  const productIds = stockRows.map((row: any) => row.product_id);
  const { data: productRows } = selectedBranch && productIds.length
    ? await access.db
        .from("products")
        .select("id,name,sku,barcode,selling_price,unit_cost")
        .eq("business_id", access.businessId)
        .eq("status", "active")
        .in("id", productIds)
    : { data: [] };
  const stockByProduct = new Map(stockRows.map((row: any) => [row.product_id, row]));
  const sellable = (productRows || []).map((product: any) => {
    const row: any = stockByProduct.get(product.id);
    return { ...product, quantity_on_hand: Number(row?.quantity_on_hand || 0), reorder_level: Number(row?.reorder_level || 0) };
  }).sort((a: any, b: any) => a.name.localeCompare(b.name));

  return (
    <PosWorkspace
      products={sellable}
      catalogProductCount={catalogCountResult.count || 0}
      inStockProductCount={stockResult.count || 0}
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
