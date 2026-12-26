"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type DailyRevenuePoint = {
  date: string;
  amount: number;
};

type DailyRevenueChartProps = {
  data: DailyRevenuePoint[];
  currency: string;
};

const compactNumber = (value: number, currency: string) =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: currency || "PHP",
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);

const fullMoney = (value: number, currency: string) =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: currency || "PHP",
    maximumFractionDigits: 2,
  }).format(value);

function formatDate(date: string) {
  // Use noon in Manila to avoid shifting a date across time zones.
  return new Intl.DateTimeFormat("en-PH", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Manila",
  }).format(new Date(`${date}T12:00:00+08:00`));
}

function RevenueTooltip({
  active,
  payload,
  label,
  currency,
}: {
  active?: boolean;
  payload?: Array<{ value?: number; payload?: DailyRevenuePoint }>;
  label?: string;
  currency: string;
}) {
  if (!active || !payload?.length) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="min-w-[170px] rounded-xl border border-[#dfe9e1] bg-white px-3.5 py-3 shadow-[0_12px_32px_rgba(20,50,30,.12)]">
      <p className="text-[11px] font-semibold text-[#718078]">
        {formatDate(point.date)}
      </p>
      <p className="mt-1 text-sm font-extrabold text-[#17251e]">
        {fullMoney(Number(point.amount || 0), currency)}
      </p>
      {Number(point.amount || 0) === 0 && (
        <p className="mt-1 text-[10px] text-[#87938c]">No recorded sales</p>
      )}
    </div>
  );
}

export function DailyRevenueChart({ data, currency }: DailyRevenueChartProps) {
  const values = data.map((point) => Number(point.amount || 0));
  const total = values.reduce((sum, value) => sum + value, 0);
  const peak = Math.max(0, ...values);
  const activeDays = values.filter((value) => value > 0).length;
  const average = activeDays ? total / activeDays : 0;

  return (
    <div className="w-full">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4 text-[11px] text-[#718078]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm bg-[#16804d]" />
            Daily revenue
          </span>
          <span>{activeDays} sales {activeDays === 1 ? "day" : "days"}</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-[#87938c]">
          <span>Average on sales days: <strong className="font-bold text-[#405247]">{fullMoney(average, currency)}</strong></span>
          <span>Peak: <strong className="font-bold text-[#405247]">{fullMoney(peak, currency)}</strong></span>
        </div>
      </div>

      <div className="h-[250px] w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <BarChart
            data={data}
            margin={{ top: 12, right: 12, left: 4, bottom: 4 }}
            barCategoryGap="24%"
          >
            <CartesianGrid
              stroke="#edf2ee"
              strokeDasharray="3 3"
              vertical={false}
            />
            <XAxis
              dataKey="date"
              axisLine={{ stroke: "#e7eee8" }}
              tickLine={false}
              tick={{ fill: "#87938c", fontSize: 10 }}
              minTickGap={18}
              tickFormatter={(value: string) => {
                const date = new Date(`${value}T12:00:00+08:00`);
                return new Intl.DateTimeFormat("en-PH", {
                  day: "numeric",
                  month: "short",
                  timeZone: "Asia/Manila",
                }).format(date);
              }}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              width={62}
              tick={{ fill: "#87938c", fontSize: 10 }}
              tickFormatter={(value: number) => compactNumber(Number(value), currency)}
              domain={[0, "auto"]}
              allowDecimals={false}
            />
            <Tooltip
              cursor={{ fill: "#f3f8f4" }}
              content={<RevenueTooltip currency={currency} />}
            />
            <Bar
              dataKey="amount"
              name="Revenue"
              fill="#16804d"
              radius={[4, 4, 0, 0]}
              maxBarSize={22}
              minPointSize={0}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-2 text-[10px] leading-4 text-[#9aa59e]">
        All calendar days are included, including days with no recorded sales. Bar heights use the same linear currency scale; unusually large days are not hidden or capped.
      </p>
    </div>
  );
}
