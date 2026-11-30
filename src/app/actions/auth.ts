"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { unstable_rethrow } from "next/navigation";
import { AUTH_COOKIE, DEMO_LOGIN_ACCOUNTS, homeForRole } from "@/lib/auth";
import { verifyPassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";

export type LoginState = { error: string | null };

const LOGIN_EMAILS: ReadonlySet<string> = new Set(
  DEMO_LOGIN_ACCOUNTS.map((a) => a.email),
);

export async function loginWithPassword(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  try {
    const email = String(formData.get("email") ?? "")
      .trim()
      .toLowerCase();
    const password = String(formData.get("password") ?? "");

    if (!email || !password) {
      return { error: "Введите логин и пароль." };
    }

    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        memberships: { take: 1 },
      },
    });

    if (!user || user.memberships.length === 0) {
      return { error: "Неверный логин или пароль." };
    }

    // Только четыре демо-кабинета (не washer/mechanic).
    if (!LOGIN_EMAILS.has(user.email)) {
      return { error: "Неверный логин или пароль." };
    }

    if (!verifyPassword(password, user.passwordHash)) {
      return { error: "Неверный логин или пароль." };
    }

    const jar = await cookies();
    jar.set(AUTH_COOKIE, user.id, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 14,
    });

    redirect(homeForRole(user.memberships[0].role));
  } catch (error) {
    unstable_rethrow(error);
    console.error("loginWithPassword", error);
    return { error: "Не удалось войти. Попробуйте ещё раз." };
  }
}

export async function logout() {
  const jar = await cookies();
  jar.delete(AUTH_COOKIE);
  redirect("/");
}
