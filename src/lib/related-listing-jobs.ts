import { DISTRICTS, formatDistrictLabel } from "@/data/districts";
import { resolveDistrictSeoPaths } from "@/lib/district-seo-paths";
import { JOB_TYPES, type District, type JobType } from "@/types/job";

export function isRelatedListingDistrict(
  value: string | null | undefined,
): value is District {
  return Boolean(value && (DISTRICTS as string[]).includes(value));
}

export function isRelatedListingJobType(
  value: string | null | undefined,
): value is JobType {
  return Boolean(value && (JOB_TYPES as string[]).includes(value));
}

/** 関連求人セクションは、エリア1件かつ職種1件のときだけ出す。職種「すべて」では出さない。 */
export function canShowRelatedListingSections(
  district: string | null | undefined,
  jobType: string | null | undefined,
): district is District {
  return isRelatedListingDistrict(district) && isRelatedListingJobType(jobType);
}

export function relatedSameAreaOtherTypesHeading(district: District): string {
  return `${formatDistrictLabel(district)}の他業種の求人`;
}

export function relatedOtherAreasSameTypeHeading(
  district: District,
  jobType: JobType,
): string {
  const { jobTypeLabel } = resolveDistrictSeoPaths({ district, jobType });
  return `${formatDistrictLabel(district)}以外の${jobTypeLabel}求人`;
}
