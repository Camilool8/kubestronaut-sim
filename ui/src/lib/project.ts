export const COURSE_URL: string = __COURSE_URL__;
export const APP_VERSION: string = __APP_VERSION__;

const WEBSITE = "https://camilool8.github.io/kubestronaut-sim/";
const REPO = "https://github.com/Camilool8/kubestronaut-sim";
const DOCS = "https://github.com/Camilool8/kubestronaut-sim/blob/main/docs/README.md";

export function projectLinks(courseUrl: string): {
  id: "course" | "website" | "repo" | "docs";
  label: string;
  href: string;
}[] {
  const links: {
    id: "course" | "website" | "repo" | "docs";
    label: string;
    href: string;
  }[] = [];
  const course = courseUrl.trim();
  if (course) {
    links.push({ id: "course", label: "Course", href: course });
  }
  links.push(
    { id: "website", label: "Website", href: WEBSITE },
    { id: "repo", label: "GitHub", href: REPO },
    { id: "docs", label: "Docs", href: DOCS },
  );
  return links;
}
