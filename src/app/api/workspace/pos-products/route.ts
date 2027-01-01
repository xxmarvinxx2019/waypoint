import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getWorkspaceAccess, getAccessibleBranches, requirePermission } from "@/lib/workspace/access";

export async function GET(request: Request) {
  const access = await getWorkspaceAccess();
  if (!access) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const denied = requirePermission(access, "sales.view");
  if (denied) return NextResponse.json({ error: denied.error }, { status: denied.status });

  const url = new URL(request.url);
  const page = Math.max(1, Number(url.searchParams.get("page") || 1));
  const pageSize = Math.min(48, Math.max(12, Number(url.searchParams.get("pageSize") || 24)));
  const search = (url.searchParams.get("q") || "").trim().slice(0, 80);
  const branches = await getAccessibleBranches(access);
  const cookieStore = await cookies();
  const branchId = url.searchParams.get("branchId") || cookieStore.get("waypoint_branch_id")?.value || "";
  const branch = branches.find((item: any) => item.id === branchId) || (branches.length === 1 ? branches[0] : null);
  if (!branch) return NextResponse.json({ error: "Select a branch before loading POS products." }, { status: 400 });

  const db = access.db;
  let productIds: string[] = [];
  let stockRows: any[] = [];
  let total = 0;

  if (search) {
    const safe = search.replace(/[%,()]/g, " ").replace(/\\s+/g, " ").trim();
    const { data: matches, error: productError } = await db
      .from("products")
      .select("id,name,sku,barcode,selling_price,unit_cost")
      .eq("business_id", access.businessId)
      .eq("status", "active")
      .or(`name.ilike.%${safe}%,sku.ilike.%${safe}%,barcode.ilike.%${safe}%`)
      .order("name")
      .limit(1000);
    if (productError) return NextResponse.json({ error: productError.message }, { status: 400 });
    productIds = (matches || []).map((item: any) => item.id);
    if (productIds.length) {
      const { data, error, count } = await db
        .from("inventory_records")
        .select("product_id,quantity_on_hand,reorder_level", { count: "exact" })
        .eq("business_id", access.businessId)
        .eq("branch_id", branch.id)
        .gt("quantity_on_hand", 0)
        .in("product_id", productIds);
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      stockRows = data || [];
      total = count || 0;
      const stockById = new Map(stockRows.map((row: any) => [row.product_id, row]));
      const sellable = (matches || []).flatMap((product: any) => {
        const stock: any = stockById.get(product.id);
        return stock ? [{ ...product, quantity_on_hand: Number(stock.quantity_on_hand), reorder_level: Number(stock.reorder_level || 0) }] : [];
      });
      const start = (page - 1) * pageSize;
      return NextResponse.json({ products: sellable.slice(start, start + pageSize), total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) });
    }
  } else {
    const start = (page - 1) * pageSize;
    const { data, error, count } = await db
      .from("inventory_records")
      .select("product_id,quantity_on_hand,reorder_level", { count: "exact" })
      .eq("business_id", access.businessId)
      .eq("branch_id", branch.id)
      .gt("quantity_on_hand", 0)
      .order("product_id")
      .range(start, start + pageSize - 1);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    stockRows = data || [];
    total = count || 0;
    productIds = stockRows.map((row: any) => row.product_id);
  }

  if (!productIds.length) {
    return NextResponse.json({ products: [], total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) });
  }

  const { data: products, error: productsError } = await db
    .from("products")
    .select("id,name,sku,barcode,selling_price,unit_cost")
    .eq("business_id", access.businessId)
    .eq("status", "active")
    .in("id", productIds);
  if (productsError) return NextResponse.json({ error: productsError.message }, { status: 400 });
  const stockById = new Map(stockRows.map((row: any) => [row.product_id, row]));
  const result = (products || []).map((product: any) => {
    const stock: any = stockById.get(product.id);
    return { ...product, quantity_on_hand: Number(stock?.quantity_on_hand || 0), reorder_level: Number(stock?.reorder_level || 0) };
  }).sort((a: any, b: any) => a.name.localeCompare(b.name));

  return NextResponse.json({ products: result, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) });
}
