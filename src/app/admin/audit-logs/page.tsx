"use client";
import ManagementTable from "../_components/management-table";
export default function Page(){return <ManagementTable config={{title:"Audit logs",description:"Trace administrative actions and changes across the platform.",rpc:"admin_list_audit_logs",statusFilter:false,columns:[{key:"action",label:"Action"},{key:"actor_name",label:"Administrator"},{key:"actor_email",label:"Email"},{key:"entity_type",label:"Record type"},{key:"business_name",label:"Business"},{key:"created_at",label:"Timestamp",render:v=>v?new Date(v).toLocaleString():"—"}]}}/>}
