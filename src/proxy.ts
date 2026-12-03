import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/** www.demo → demo; www → apex. Клиентский demo. не трогаем. */
export function proxy(request: NextRequest) {
  const host = (
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    request.headers.get("host") ||
    ""
  )
    .toLowerCase()
    .split(":")[0]
    .replace(/\.$/, "");

  if (host === "www.demo.washcore.ru") {
    const url = request.nextUrl.clone();
    url.host = "demo.washcore.ru";
    url.port = "";
    url.protocol = "https:";
    return NextResponse.redirect(url, 308);
  }

  if (host === "www.washcore.ru") {
    const url = request.nextUrl.clone();
    url.host = "washcore.ru";
    url.port = "";
    url.protocol = "https:";
    return NextResponse.redirect(url, 308);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
