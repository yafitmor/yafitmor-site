// Shows the shop only to visitors whose IP is in Israel.
// Everyone else gets the English "Coming soon" page.
// The admin panel (/admin) stays reachable from anywhere, so the studio can manage the site while abroad.
export default async (request, context) => {
  const country = context.geo?.country?.code;
  if (country !== "IL") {
    return context.rewrite("/coming-soon.html");
  }
  return context.next();
};

export const config = {
  path: "/*",
  excludedPath: ["/coming-soon.html", "/admin", "/admin/*"]
};
