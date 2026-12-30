import {NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
export const dynamic="force-dynamic";
export async function GET(){try{const db=await createClient();const {data,error}=await db.rpc("public_list_subscription_plans");if(error)throw error;return NextResponse.json({plans:data??[]},{headers:{"Cache-Control":"public, s-maxage=60, stale-while-revalidate=300"}})}catch(e){return NextResponse.json({error:e instanceof Error?e.message:"Unable to load plans",plans:[]},{status:500})}}
