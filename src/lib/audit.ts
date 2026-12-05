import { prisma } from "@/lib/prisma";
import { getClientIp } from "@/lib/request-ip";

export type AuditActor = {
  id: string;
  email?: string | null;
  role?: string | null;
};

export type AuditInput = {
  action: string;
  organizationId?: string | null;
  actor?: AuditActor | null;
  targetType?: string | null;
  targetId?: string | null;
  meta?: Record<string, unknown>;
  ip?: string | null;
};

export const AUDIT_ACTION_LABEL: Record<string, string> = {
  "auth.login.success": "Успешный вход",
  "auth.login.failed": "Неудачный вход",
  "auth.logout": "Выход из системы",
  "auth.sessions.revoked": "Выход со всех устройств",
  "auth.password.reset": "Сброс пароля клиента",
  "auth.2fa.login.success": "Вход админа с 2FA",
  "auth.2fa.login.failed": "Ошибка кода 2FA",
  "auth.2fa.enabled": "Включена 2FA",
  "auth.2fa.disabled": "Отключена 2FA",
  "auth.2fa.recovery_regenerated": "Перевыпуск резервных кодов 2FA",
  "phone_verify.blocked": "Блокировка отправки SMS/звонка",
  "platform.wash.created": "Создана мойка",
  "platform.wash.paid": "Отмечена оплата мойки",
  "platform.wash.trial_updated": "Изменён пробный период",
  "platform.wash.owner_password_set": "Смена пароля владельца",
  "platform.wash.owner_invite_resent": "Повторный invite владельцу",
  "email.reset_requested": "Запрос сброса пароля",
  "email.password_reset.queued": "Письмо сброса пароля (очередь)",
  "email.password_reset.sent": "Письмо сброса пароля отправлено",
  "email.owner_invite.queued": "Invite владельцу (очередь)",
  "email.owner_invite.sent": "Invite владельцу отправлен",
  "platform.wash.archived": "Мойка отправлена в архив",
  "platform.wash.restored": "Мойка возвращена из архива",
  "platform.wash.deleted": "Мойка удалена",
  "staff.user.created": "Создан сотрудник",
  "customer.deleted": "Удалён клиент",
  "vehicle.deleted": "Удалён автомобиль",
  "service.deleted": "Удалена услуга",
  "work_order.closed": "Закрыт заказ-наряд",
  "accounting.feature_toggled": "Изменён модуль учёта",
};

export async function recordAudit(input: AuditInput): Promise<void> {
  try {
    const ip = input.ip !== undefined ? input.ip : await getClientIp();
    const metaJson =
      input.meta && Object.keys(input.meta).length > 0
        ? JSON.stringify(input.meta).slice(0, 2000)
        : null;

    await prisma.auditLog.create({
      data: {
        organizationId: input.organizationId ?? null,
        actorUserId: input.actor?.id ?? null,
        actorEmail: input.actor?.email ?? null,
        actorRole: input.actor?.role ?? null,
        action: input.action,
        targetType: input.targetType ?? null,
        targetId: input.targetId ?? null,
        ip,
        metaJson,
      },
    });
  } catch (error) {
    console.error("recordAudit failed", input.action, error);
  }
}
