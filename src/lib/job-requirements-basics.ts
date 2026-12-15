import type { Job } from "@/types/job";

export type JobRequirementBasicRow = {
  label: string;
  value: string;
};

function trimText(value: unknown): string {
  if (value == null) return "";
  return String(value).trim();
}

function buildSalaryDisplay(job: Job): string {
  const parts: string[] = [];
  const regular = trimText(job.regularHourlyPay);
  const trial = trimText(job.trialHourlyPay);
  if (regular) parts.push(`本入 ${regular}`);
  if (trial) parts.push(`体入 ${trial}`);
  if (parts.length > 0) return parts.join(" / ");

  const salary = trimText(job.salary);
  if (salary && salary !== "未設定") return salary;
  return "";
}

/**
 * 募集要項の基本情報一覧。未登録は出さない（勝手に補完しない）。
 */
export function buildJobRequirementBasicRows(job: Job): JobRequirementBasicRow[] {
  const rows: JobRequirementBasicRow[] = [];

  const jobType = trimText(job.jobType);
  if (jobType) rows.push({ label: "職種", value: jobType });

  const employmentType = trimText(job.employmentType);
  if (employmentType) rows.push({ label: "雇用形態", value: employmentType });

  const requirements = Array.isArray(job.requirements)
    ? job.requirements.map((item) => String(item ?? "").trim()).filter(Boolean)
    : [];
  if (requirements.length > 0) {
    rows.push({ label: "応募資格", value: requirements.join("、") });
  }

  const salary = buildSalaryDisplay(job);
  if (salary) rows.push({ label: "給与", value: salary });

  const transportation = trimText(job.transportationAllowance);
  if (transportation) rows.push({ label: "交通費", value: transportation });

  const workDays = trimText(job.workDays);
  if (workDays) rows.push({ label: "勤務日", value: workDays });

  const workHours = trimText(job.workHours) || trimText(job.businessHours);
  if (workHours) rows.push({ label: "勤務時間", value: workHours });

  const holidays = trimText(job.holidays);
  if (holidays) rows.push({ label: "休日", value: holidays });

  const duties = trimText(job.jobDuties);
  if (duties) rows.push({ label: "仕事内容", value: duties });

  return rows;
}

export function hasJobRequirementsSection(
  basicRows: JobRequirementBasicRow[],
  benefitGroupCount: number,
  otherBenefitCount: number,
) {
  return (
    basicRows.length > 0 || benefitGroupCount > 0 || otherBenefitCount > 0
  );
}
