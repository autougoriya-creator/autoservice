import {
  PrismaClient,
  Role,
  BookingStatus,
  WorkOrderStatus,
  PaymentMethod,
  PayMode,
} from "@prisma/client";
import { hashPassword } from "../src/lib/password";
import { importStarterCatalog, linkVehiclesToCatalog } from "../src/lib/vehicle-catalog";

const prisma = new PrismaClient();

/** Общий пароль демо-кабинетов. На VPS задай DEMO_PASSWORD и при ротации — scripts/set-demo-passwords.ts */
function demoPassword(): string {
  const fromEnv = process.env.DEMO_PASSWORD?.trim();
  if (fromEnv && fromEnv.length >= 8) return fromEnv;
  return "WashDemo!change-me";
}

/** Отдельный пароль админа портала (platform@washcore.local). */
function platformAdminPassword(): string {
  const fromEnv = process.env.PLATFORM_ADMIN_PASSWORD?.trim();
  if (fromEnv && fromEnv.length >= 10) return fromEnv;
  return demoPassword();
}

async function main() {
  const passwordHash = hashPassword(demoPassword());
  const platformPasswordHash = hashPassword(platformAdminPassword());
  await prisma.auditLog.deleteMany();
  await prisma.phoneVerifyChallenge.deleteMany();
  await prisma.stockMovement.deleteMany();
  await prisma.serviceFluidNorm.deleteMany();
  await prisma.serviceClassPrice.deleteMany();
  await prisma.fluidSku.deleteMany();
  await prisma.staffShift.deleteMany();
  await prisma.postAssignment.deleteMany();
  await prisma.staffProfile.deleteMany();
  await prisma.workOrderLine.deleteMany();
  await prisma.workOrder.deleteMany();
  await prisma.bookingLine.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.service.deleteMany();
  await prisma.vehicle.deleteMany();
  await prisma.vehicleModel.deleteMany();
  await prisma.vehicleMake.deleteMany();
  await prisma.vehicleClass.deleteMany();
  await prisma.customer.deleteMany();
  await prisma.order.deleteMany();
  await prisma.servicePost.deleteMany();
  await prisma.membership.deleteMany();
  await prisma.user.deleteMany();
  await prisma.organization.deleteMany();

  const platformOrg = await prisma.organization.create({
    data: {
      name: "WashCore Platform",
      slug: "_platform",
      workOrderSeq: 0,
    },
  });

  const platformAdmin = await prisma.user.create({
    data: {
      email: "platform@washcore.local",
      name: "Админ системы",
      phone: "+7 (900) 000-00-01",
      passwordHash: platformPasswordHash,
    },
  });

  await prisma.membership.create({
    data: {
      organizationId: platformOrg.id,
      userId: platformAdmin.id,
      role: Role.PLATFORM_ADMIN,
    },
  });

  const org = await prisma.organization.create({
    data: {
      name: "Автомойка Север",
      // Демо-мойка org slug=demo → клиенты на demo.washcore.ru
      slug: "demo",
      workOrderSeq: 0,
      /// 15% бонуса админу от суммы доп. услуг после самозаписи
      adminUpsellBonusPercent: 15,
      featureStaffPayroll: true,
      featureClientLoyalty: true,
      featureWarehouse: true,
      featureAdminUpsellBonus: true,
      clientLoyaltyEarnPercent: 5,
    },
  });

  const owner = await prisma.user.create({
    data: {
      email: "owner@demo.local",
      name: "Ирина Владельцева",
      phone: "+7 (900) 111-22-33",
      passwordHash,
    },
  });

  const admin = await prisma.user.create({
    data: {
      email: "admin@demo.local",
      name: "Ольга Админова",
      phone: "+7 (900) 101-20-30",
      passwordHash,
    },
  });

  const staff = await prisma.user.create({
    data: {
      email: "staff@demo.local",
      name: "Сергей Мастеров",
      phone: "+7 (900) 222-33-44",
      passwordHash,
    },
  });

  const washer = await prisma.user.create({
    data: {
      email: "washer@demo.local",
      name: "Павел Мойщиков",
      phone: "+7 (900) 444-55-66",
      passwordHash,
    },
  });

  const mechanic = await prisma.user.create({
    data: {
      email: "mechanic@demo.local",
      name: "Дмитрий Слесарев",
      phone: "+7 (900) 777-88-99",
      passwordHash,
    },
  });

  const clientUser = await prisma.user.create({
    data: {
      email: "client@demo.local",
      name: "Алексей Клиентов",
      phone: "+7 (900) 333-44-55",
      passwordHash,
    },
  });

  await prisma.membership.createMany({
    data: [
      { organizationId: org.id, userId: owner.id, role: Role.OWNER },
      { organizationId: org.id, userId: admin.id, role: Role.ADMIN },
      { organizationId: org.id, userId: staff.id, role: Role.STAFF },
      { organizationId: org.id, userId: washer.id, role: Role.STAFF },
      { organizationId: org.id, userId: mechanic.id, role: Role.STAFF },
      { organizationId: org.id, userId: clientUser.id, role: Role.CLIENT },
    ],
  });

  const postHours = [
    { name: "Пост 1 — мойка", workStartHour: 8, workEndHour: 20 },
    { name: "Пост 2 — мойка", workStartHour: 10, workEndHour: 18 },
    { name: "Пост 3 — детейлинг", workStartHour: 9, workEndHour: 19 },
  ];
  const posts = await Promise.all(
    postHours.map((cfg, index) =>
      prisma.servicePost.create({
        data: {
          name: cfg.name,
          sortOrder: index + 1,
          organizationId: org.id,
          workStartHour: cfg.workStartHour,
          workEndHour: cfg.workEndHour,
        },
      }),
    ),
  );

  // Клиент = телефон (нормализованный ID в тенанте)
  const customerAlex = await prisma.customer.create({
    data: {
      organizationId: org.id,
      userId: clientUser.id,
      name: "Алексей Клиентов",
      phone: "+79003334455",
      email: "client@demo.local",
      notes: "Постоянный клиент, предпочитает пост 1",
    },
  });

  const customerMaria = await prisma.customer.create({
    data: {
      organizationId: org.id,
      name: "Мария Орлова",
      phone: "+79005556677",
      email: "maria@example.com",
    },
  });

  const customerIvan = await prisma.customer.create({
    data: {
      organizationId: org.id,
      name: "Иван Петров",
      phone: "+79008889900",
    },
  });

  const [class1, class2, class3] = await Promise.all(
    [
      { code: "1", name: "Легковой", sortOrder: 1 },
      { code: "2", name: "Кроссовер", sortOrder: 2 },
      { code: "3", name: "Внедорожник / минивэн", sortOrder: 3 },
    ].map((c) =>
      prisma.vehicleClass.create({
        data: { organizationId: org.id, ...c },
      }),
    ),
  );

  await importStarterCatalog(prisma, org.id);

  const camry = await prisma.vehicle.create({
    data: {
      organizationId: org.id,
      customerId: customerAlex.id,
      vehicleClassId: class1.id,
      make: "Toyota",
      model: "Camry",
      plate: "А123ВС777",
      year: 2021,
      color: "Чёрный",
    },
  });

  const sportage = await prisma.vehicle.create({
    data: {
      organizationId: org.id,
      customerId: customerAlex.id,
      vehicleClassId: class2.id,
      make: "Kia",
      model: "Sportage",
      plate: "К456ОР777",
      year: 2019,
      color: "Серый",
    },
  });

  const polo = await prisma.vehicle.create({
    data: {
      organizationId: org.id,
      customerId: customerMaria.id,
      vehicleClassId: class1.id,
      make: "Volkswagen",
      model: "Polo",
      plate: "М789ТУ199",
      year: 2018,
      color: "Белый",
    },
  });

  const vesta = await prisma.vehicle.create({
    data: {
      organizationId: org.id,
      customerId: customerIvan.id,
      vehicleClassId: class1.id,
      make: "Lada",
      model: "Vesta",
      plate: "В321АА50",
      year: 2022,
    },
  });

  /** Базовая цена = класс 1; множители для 2 и 3. */
  const serviceDefs: {
    name: string;
    durationMin: number;
    prices: [number, number, number];
  }[] = [
    { name: "Экспресс-мойка", durationMin: 20, prices: [600, 750, 900] },
    { name: "Комплексная мойка", durationMin: 45, prices: [1200, 1500, 1800] },
    { name: "Химчистка салона", durationMin: 180, prices: [4500, 5200, 6000] },
    { name: "Полировка кузова", durationMin: 240, prices: [8000, 9500, 11000] },
    { name: "Мойка двигателя", durationMin: 40, prices: [1800, 2000, 2200] },
    { name: "Пылесос салона", durationMin: 15, prices: [400, 500, 600] },
  ];

  const services = await Promise.all(
    serviceDefs.map((s) =>
      prisma.service.create({
        data: {
          organizationId: org.id,
          name: s.name,
          priceRub: s.prices[0],
          durationMin: s.durationMin,
        },
      }),
    ),
  );

  const classes = [class1, class2, class3];
  await prisma.serviceClassPrice.createMany({
    data: services.flatMap((service, i) =>
      classes.map((vc, ci) => ({
        organizationId: org.id,
        serviceId: service.id,
        vehicleClassId: vc.id,
        priceRub: serviceDefs[i].prices[ci],
      })),
    ),
  });
  // Склад техжидкостей + нормы расхода на услуги
  const shampoo = await prisma.fluidSku.create({
    data: {
      organizationId: org.id,
      name: "Шампунь активный",
      unit: "л",
      skuCode: "SH-01",
      quantityOnHand: 40,
    },
  });
  const wax = await prisma.fluidSku.create({
    data: {
      organizationId: org.id,
      name: "Воск холодный",
      unit: "л",
      skuCode: "WX-02",
      quantityOnHand: 18,
    },
  });
  const engineCleaner = await prisma.fluidSku.create({
    data: {
      organizationId: org.id,
      name: "Очиститель двигателя",
      unit: "л",
      skuCode: "EN-03",
      quantityOnHand: 12,
    },
  });
  const polish = await prisma.fluidSku.create({
    data: {
      organizationId: org.id,
      name: "Полироль кузова",
      unit: "мл",
      skuCode: "PL-04",
      quantityOnHand: 2500,
    },
  });

  const svcByName = Object.fromEntries(services.map((s) => [s.name, s]));
  await prisma.serviceFluidNorm.createMany({
    data: [
      {
        organizationId: org.id,
        serviceId: svcByName["Экспресс-мойка"].id,
        fluidSkuId: shampoo.id,
        quantityPerUnit: 0.05,
      },
      {
        organizationId: org.id,
        serviceId: svcByName["Комплексная мойка"].id,
        fluidSkuId: shampoo.id,
        quantityPerUnit: 0.12,
      },
      {
        organizationId: org.id,
        serviceId: svcByName["Комплексная мойка"].id,
        fluidSkuId: wax.id,
        quantityPerUnit: 0.04,
      },
      {
        organizationId: org.id,
        serviceId: svcByName["Мойка двигателя"].id,
        fluidSkuId: engineCleaner.id,
        quantityPerUnit: 0.25,
      },
      {
        organizationId: org.id,
        serviceId: svcByName["Полировка кузова"].id,
        fluidSkuId: polish.id,
        quantityPerUnit: 80,
      },
    ],
  });

  await prisma.stockMovement.createMany({
    data: [
      {
        organizationId: org.id,
        fluidSkuId: shampoo.id,
        type: "RECEIPT",
        quantityDelta: 40,
        quantityAfter: 40,
        note: "Начальный остаток (демо)",
        createdById: owner.id,
      },
      {
        organizationId: org.id,
        fluidSkuId: wax.id,
        type: "RECEIPT",
        quantityDelta: 20,
        quantityAfter: 20,
        note: "Начальный остаток (демо)",
        createdById: owner.id,
      },
      {
        organizationId: org.id,
        fluidSkuId: wax.id,
        type: "CONSUMPTION",
        quantityDelta: -2,
        quantityAfter: 18,
        note: "Ручной расход за смену",
        createdById: admin.id,
      },
      {
        organizationId: org.id,
        fluidSkuId: engineCleaner.id,
        type: "RECEIPT",
        quantityDelta: 12,
        quantityAfter: 12,
        note: "Начальный остаток (демо)",
        createdById: owner.id,
      },
      {
        organizationId: org.id,
        fluidSkuId: polish.id,
        type: "RECEIPT",
        quantityDelta: 2500,
        quantityAfter: 2500,
        note: "Начальный остаток (демо)",
        createdById: owner.id,
      },
      {
        organizationId: org.id,
        fluidSkuId: shampoo.id,
        type: "INVENTORY",
        quantityDelta: 0,
        quantityAfter: 40,
        note: "Инвентаризация — совпало с учётом",
        createdById: admin.id,
      },
    ],
  });

  const now = new Date();
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const at = (hour: number, minute = 0) => {
    const d = new Date(today);
    d.setHours(hour, minute, 0, 0);
    return d;
  };
  const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000);
  tomorrow.setHours(10, 0, 0, 0);

  const svc = Object.fromEntries(services.map((s) => [s.name, s]));

  async function seedBooking(opts: {
    postId: string;
    startsAt: Date;
    status: BookingStatus;
    vehicleInfo: string;
    serviceNames: string[];
    /** optional override of catalog sum */
    plannedAmountRub?: number;
    durationMin?: number;
    customerId?: string;
    vehicleId?: string;
    workOrderId?: string;
    cancelReason?: string;
    cancelledAt?: Date;
    fromClient?: boolean;
  }) {
    const lines = opts.serviceNames.map((name) => {
      const s = svc[name];
      return {
        organizationId: org.id,
        serviceId: s?.id ?? null,
        name,
        priceRub: s?.priceRub ?? 0,
        durationMin: s?.durationMin ?? 30,
        quantity: 1,
      };
    });
    const plannedAmountRub =
      opts.plannedAmountRub ??
      lines.reduce((sum, l) => sum + l.priceRub * l.quantity, 0);
    const durationMin =
      opts.durationMin ??
      Math.max(
        15,
        lines.reduce((sum, l) => sum + l.durationMin * l.quantity, 0),
      );
    const serviceName = opts.serviceNames.join(", ");
    return prisma.booking.create({
      data: {
        organizationId: org.id,
        clientId: clientUser.id,
        customerId: opts.customerId,
        postId: opts.postId,
        serviceName,
        plannedAmountRub,
        vehicleInfo: opts.vehicleInfo,
        vehicleId: opts.vehicleId,
        startsAt: opts.startsAt,
        durationMin,
        status: opts.status,
        workOrderId: opts.workOrderId,
        cancelReason: opts.cancelReason,
        cancelledAt: opts.cancelledAt,
        fromClient:
          opts.fromClient ?? opts.status === BookingStatus.NEW_FROM_CLIENT,
        lines: { create: lines },
      },
    });
  }

  // Dense day occupancy with catalog prices for план выручки
  await seedBooking({
    postId: posts[0].id,
    startsAt: at(11, 0),
    status: BookingStatus.CONFIRMED,
    vehicleInfo: "Toyota Camry · А123ВС777",
    serviceNames: ["Комплексная мойка"],
    customerId: customerAlex.id,
    vehicleId: camry.id,
  });
  await seedBooking({
    postId: posts[0].id,
    startsAt: at(14, 0),
    status: BookingStatus.CONFIRMED,
    vehicleInfo: "Lada Vesta · В321АА50",
    serviceNames: ["Пылесос салона"],
    customerId: customerIvan.id,
    vehicleId: vesta.id,
  });
  await seedBooking({
    postId: posts[0].id,
    startsAt: at(16, 30),
    status: BookingStatus.NEW,
    vehicleInfo: "Toyota Camry · А123ВС777",
    serviceNames: ["Экспресс-мойка"],
    customerId: customerAlex.id,
    vehicleId: camry.id,
  });
  await seedBooking({
    postId: posts[1].id,
    startsAt: at(10, 30),
    status: BookingStatus.CONFIRMED,
    vehicleInfo: "Kia Sportage · К456ОР777",
    serviceNames: ["Мойка двигателя"],
    customerId: customerAlex.id,
    vehicleId: sportage.id,
  });
  await seedBooking({
    postId: posts[1].id,
    startsAt: at(13, 0),
    status: BookingStatus.CONFIRMED,
    vehicleInfo: "Lada Vesta · В321АА50",
    serviceNames: ["Экспресс-мойка"],
    customerId: customerIvan.id,
    vehicleId: vesta.id,
  });
  await seedBooking({
    postId: posts[1].id,
    startsAt: at(15, 0),
    status: BookingStatus.NEW,
    vehicleInfo: "Volkswagen Polo · М789ТУ199",
    serviceNames: ["Комплексная мойка", "Экспресс-мойка"],
    plannedAmountRub: 1700,
    customerId: customerMaria.id,
    vehicleId: polo.id,
  });
  await seedBooking({
    postId: posts[1].id,
    startsAt: at(18, 0),
    status: BookingStatus.NEW,
    vehicleInfo: "Toyota Camry · А123ВС777",
    serviceNames: ["Экспресс-мойка"],
    customerId: customerAlex.id,
    vehicleId: camry.id,
  });
  await seedBooking({
    postId: posts[2].id,
    startsAt: at(15, 0),
    status: BookingStatus.CONFIRMED,
    vehicleInfo: "Volkswagen Polo · М789ТУ199",
    serviceNames: ["Полировка кузова"],
    customerId: customerMaria.id,
    vehicleId: polo.id,
  });
  await seedBooking({
    postId: posts[2].id,
    startsAt: tomorrow,
    status: BookingStatus.NEW_FROM_CLIENT,
    vehicleInfo: "Toyota Camry · А123ВС777",
    serviceNames: ["Полировка кузова", "Мойка двигателя"],
    customerId: customerAlex.id,
    vehicleId: camry.id,
  });
  await seedBooking({
    postId: posts[2].id,
    startsAt: at(13, 0),
    status: BookingStatus.NEW_FROM_CLIENT,
    vehicleInfo: "Kia Sportage · К456ОР777",
    serviceNames: ["Пылесос салона"],
    customerId: customerAlex.id,
    vehicleId: sportage.id,
  });
  await seedBooking({
    postId: posts[0].id,
    startsAt: at(8, 0),
    status: BookingStatus.CANCELLED,
    vehicleInfo: "Toyota Camry · А123ВС777",
    serviceNames: ["Экспресс-мойка"],
    customerId: customerAlex.id,
    vehicleId: camry.id,
    cancelReason: "Клиент передумал",
    cancelledAt: at(7, 30),
  });
  await seedBooking({
    postId: posts[1].id,
    startsAt: at(9, 0),
    status: BookingStatus.CANCELLED,
    vehicleInfo: "Volkswagen Polo · М789ТУ199",
    serviceNames: ["Комплексная мойка"],
    customerId: customerMaria.id,
    vehicleId: polo.id,
    cancelReason: "Не отвечает на звонок",
    cancelledAt: at(8, 45),
  });

  const classPriceByService = new Map(
    services.map((service, i) => [
      service.id,
      new Map(
        classes.map((vc, ci) => [vc.id, serviceDefs[i].prices[ci]] as const),
      ),
    ]),
  );
  const vehicleClassOf: Record<string, string> = {
    [camry.id]: class1.id,
    [sportage.id]: class2.id,
    [polo.id]: class1.id,
    [vesta.id]: class1.id,
  };

  async function createWorkOrder(opts: {
    customerId: string;
    vehicleId: string;
    status: WorkOrderStatus;
    notes?: string;
    completedAt?: Date;
    paidAt?: Date;
    paymentMethod?: PaymentMethod;
    /** Для CASH_AND_TERMINAL — доля налом; иначе выводится из вида оплаты */
    cashPaidRub?: number;
    terminalPaidRub?: number;
    postId?: string;
    scheduledAt?: Date;
    lines: { serviceId: string; quantity?: number }[];
  }) {
    const updated = await prisma.organization.update({
      where: { id: org.id },
      data: { workOrderSeq: { increment: 1 } },
    });

    const vcId = vehicleClassOf[opts.vehicleId];
    const lineData = opts.lines.map((line) => {
      const service = services.find((s) => s.id === line.serviceId)!;
      const classPrice = vcId
        ? classPriceByService.get(service.id)?.get(vcId)
        : undefined;
      return {
        serviceId: service.id,
        name: service.name,
        priceRub: classPrice ?? service.priceRub,
        durationMin: service.durationMin,
        quantity: line.quantity ?? 1,
      };
    });
    const totalRub = lineData.reduce(
      (sum, line) => sum + line.priceRub * line.quantity,
      0,
    );

    let cashPaidRub: number | null = opts.cashPaidRub ?? null;
    let terminalPaidRub: number | null = opts.terminalPaidRub ?? null;
    if (opts.paymentMethod === PaymentMethod.CASH) {
      cashPaidRub = totalRub;
      terminalPaidRub = null;
    } else if (opts.paymentMethod === PaymentMethod.TERMINAL) {
      cashPaidRub = null;
      terminalPaidRub = totalRub;
    } else if (
      opts.paymentMethod === PaymentMethod.CASH_AND_TERMINAL &&
      cashPaidRub == null &&
      terminalPaidRub == null
    ) {
      cashPaidRub = Math.floor(totalRub / 2);
      terminalPaidRub = totalRub - cashPaidRub;
    }

    return prisma.workOrder.create({
      data: {
        organizationId: org.id,
        number: updated.workOrderSeq,
        status: opts.status,
        customerId: opts.customerId,
        vehicleId: opts.vehicleId,
        postId: opts.postId,
        scheduledAt: opts.scheduledAt,
        notes: opts.notes,
        completedAt: opts.completedAt,
        paidAt: opts.paidAt,
        paymentMethod: opts.paymentMethod,
        cashPaidRub,
        terminalPaidRub,
        lines: { create: lineData },
      },
    });
  }

  const closedToday = at(10, 15);
  const closedToday2 = at(11, 40);
  const closedOld = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);

  const woClosedMaria = await createWorkOrder({
    customerId: customerMaria.id,
    vehicleId: polo.id,
    status: WorkOrderStatus.CLOSED,
    completedAt: closedToday,
    paidAt: closedToday,
    paymentMethod: PaymentMethod.CASH,
    postId: posts[1].id,
    scheduledAt: closedToday,
    notes: "Оплата наличными сегодня · из записи",
    lines: [{ serviceId: services[0].id }],
  });

  const woClosedIvan = await createWorkOrder({
    customerId: customerIvan.id,
    vehicleId: vesta.id,
    status: WorkOrderStatus.CLOSED,
    completedAt: closedToday2,
    paidAt: closedToday2,
    paymentMethod: PaymentMethod.CASH_AND_TERMINAL,
    postId: posts[0].id,
    scheduledAt: closedToday2,
    notes: "Часть налом, часть терминалом · из записи",
    lines: [{ serviceId: services[1].id }],
  });

  await createWorkOrder({
    customerId: customerAlex.id,
    vehicleId: camry.id,
    status: WorkOrderStatus.CLOSED,
    completedAt: closedOld,
    paidAt: closedOld,
    paymentMethod: PaymentMethod.CASH,
    postId: posts[0].id,
    scheduledAt: closedOld,
    notes: "Закрыт наличными на посту 1",
    lines: [
      { serviceId: services[1].id },
      { serviceId: services[5].id },
    ],
  });

  await createWorkOrder({
    customerId: customerAlex.id,
    vehicleId: camry.id,
    status: WorkOrderStatus.CLOSED,
    completedAt: new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000),
    paidAt: new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000),
    paymentMethod: PaymentMethod.TERMINAL,
    lines: [{ serviceId: services[2].id }],
  });

  // Записи, закрытые через ЗН (для аналитики OWNER)
  await seedBooking({
    postId: posts[1].id,
    startsAt: closedToday,
    status: BookingStatus.CONFIRMED,
    vehicleInfo: "Volkswagen Polo · М789ТУ199",
    serviceNames: ["Экспресс-мойка"],
    customerId: customerMaria.id,
    vehicleId: polo.id,
    workOrderId: woClosedMaria.id,
  });
  await seedBooking({
    postId: posts[0].id,
    startsAt: closedToday2,
    status: BookingStatus.CONFIRMED,
    vehicleInfo: "Lada Vesta · В321АА50",
    serviceNames: ["Комплексная мойка"],
    customerId: customerIvan.id,
    vehicleId: vesta.id,
    workOrderId: woClosedIvan.id,
  });

  // Самозапись на 1 услугу → ЗН закрыт с допродажами (бонус админу)
  const closedUpsell = at(12, 30);
  const woUpsellAdmin = await createWorkOrder({
    customerId: customerAlex.id,
    vehicleId: camry.id,
    status: WorkOrderStatus.CLOSED,
    completedAt: closedUpsell,
    paidAt: closedUpsell,
    paymentMethod: PaymentMethod.TERMINAL,
    postId: posts[0].id,
    scheduledAt: closedUpsell,
    notes:
      "Самозапись: экспресс. На месте добавили пылесос и мойку двигателя — бонус админу",
    lines: [
      { serviceId: services[0].id },
      { serviceId: services[5].id },
      { serviceId: services[4].id },
    ],
  });
  await seedBooking({
    postId: posts[0].id,
    startsAt: closedUpsell,
    status: BookingStatus.CONFIRMED,
    fromClient: true,
    vehicleInfo: "Toyota Camry · А123ВС777",
    serviceNames: ["Экспресс-мойка"],
    customerId: customerAlex.id,
    vehicleId: camry.id,
    workOrderId: woUpsellAdmin.id,
  });

  await createWorkOrder({
    customerId: customerAlex.id,
    vehicleId: camry.id,
    status: WorkOrderStatus.IN_PROGRESS,
    postId: posts[0].id,
    scheduledAt: at(12, 0),
    notes:
      "В работе — комплекс + двигатель. Мойщик/админ могут добавить услугу в карточке ЗН",
    lines: [
      { serviceId: services[1].id },
      { serviceId: services[4].id },
    ],
  });

  await createWorkOrder({
    customerId: customerMaria.id,
    vehicleId: polo.id,
    status: WorkOrderStatus.IN_PROGRESS,
    postId: posts[1].id,
    scheduledAt: at(17, 0),
    notes: "В работе — вечерний экспресс (создан как ЗН, не запись)",
    lines: [{ serviceId: services[0].id }],
  });

  await createWorkOrder({
    customerId: customerIvan.id,
    vehicleId: vesta.id,
    status: WorkOrderStatus.IN_PROGRESS,
    postId: posts[0].id,
    scheduledAt: at(18, 30),
    notes: "В работе — общий вид для админа и мойщика",
    lines: [{ serviceId: services[1].id }],
  });

  // Списания по нормам закрытых ЗН (движения склада ↔ заказ-наряд)
  async function seedWoWriteoff(opts: {
    workOrderId: string;
    fluidSkuId: string;
    qty: number;
    when: Date;
    note: string;
  }) {
    const sku = await prisma.fluidSku.findUniqueOrThrow({
      where: { id: opts.fluidSkuId },
    });
    const quantityAfter =
      Math.round((sku.quantityOnHand - opts.qty) * 1000) / 1000;
    await prisma.fluidSku.update({
      where: { id: sku.id },
      data: { quantityOnHand: quantityAfter },
    });
    await prisma.stockMovement.create({
      data: {
        organizationId: org.id,
        fluidSkuId: opts.fluidSkuId,
        type: "CONSUMPTION",
        quantityDelta: -opts.qty,
        quantityAfter,
        note: opts.note,
        workOrderId: opts.workOrderId,
        createdById: admin.id,
        createdAt: opts.when,
      },
    });
  }

  await seedWoWriteoff({
    workOrderId: woClosedMaria.id,
    fluidSkuId: shampoo.id,
    qty: 0.05,
    when: closedToday,
    note: "Списание по нормам при закрытии ЗН",
  });
  await seedWoWriteoff({
    workOrderId: woClosedIvan.id,
    fluidSkuId: shampoo.id,
    qty: 0.12,
    when: closedToday2,
    note: "Списание по нормам при закрытии ЗН",
  });
  await seedWoWriteoff({
    workOrderId: woClosedIvan.id,
    fluidSkuId: wax.id,
    qty: 0.04,
    when: closedToday2,
    note: "Списание по нормам при закрытии ЗН",
  });
  await seedWoWriteoff({
    workOrderId: woUpsellAdmin.id,
    fluidSkuId: shampoo.id,
    qty: 0.05,
    when: closedUpsell,
    note: "Списание по нормам при закрытии ЗН",
  });
  await seedWoWriteoff({
    workOrderId: woUpsellAdmin.id,
    fluidSkuId: engineCleaner.id,
    qty: 0.25,
    when: closedUpsell,
    note: "Списание по нормам при закрытии ЗН",
  });

  // Keep legacy Order rows for older stub screens if any remain
  await prisma.order.createMany({
    data: [
      {
        organizationId: org.id,
        clientId: clientUser.id,
        title: "Экспресс-мойка + пылесос",
        amountRub: 1200,
        completedAt: new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000),
      },
      {
        organizationId: org.id,
        clientId: clientUser.id,
        title: "Химчистка салона",
        amountRub: 4500,
        completedAt: new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000),
      },
    ],
  });

  const profileOlga = await prisma.staffProfile.create({
    data: {
      organizationId: org.id,
      userId: admin.id,
      title: "Администратор",
      payMode: PayMode.SALARY,
      dealPercent: 0,
      salaryRub: 65000,
    },
  });

  const profileSergey = await prisma.staffProfile.create({
    data: {
      organizationId: org.id,
      userId: staff.id,
      title: "Старший мойщик",
      payMode: PayMode.DEAL,
      dealPercent: 35,
      salaryRub: 0,
    },
  });

  const profilePavel = await prisma.staffProfile.create({
    data: {
      organizationId: org.id,
      userId: washer.id,
      title: "Мойщик",
      payMode: PayMode.DEAL,
      dealPercent: 30,
      salaryRub: 0,
    },
  });

  const profileDmitry = await prisma.staffProfile.create({
    data: {
      organizationId: org.id,
      userId: mechanic.id,
      title: "Слесарь / детейлер",
      payMode: PayMode.SALARY,
      dealPercent: 0,
      salaryRub: 90000,
    },
  });

  // Пост 1: два мойщика с долями 60% / 40%; пост 2 — Павел; пост 3 — слесарь
  await prisma.postAssignment.createMany({
    data: [
      {
        organizationId: org.id,
        postId: posts[0].id,
        staffProfileId: profileSergey.id,
        sharePercent: 60,
      },
      {
        organizationId: org.id,
        postId: posts[0].id,
        staffProfileId: profilePavel.id,
        sharePercent: 40,
      },
      {
        organizationId: org.id,
        postId: posts[1].id,
        staffProfileId: profilePavel.id,
        sharePercent: 100,
      },
      {
        organizationId: org.id,
        postId: posts[2].id,
        staffProfileId: profileDmitry.id,
        sharePercent: 100,
      },
    ],
  });

  const shift = (
    profileId: string,
    postId: string | null,
    hourStart: number,
    hourEnd: number,
    dayOffset = 0,
  ) => {
    const startsAt = new Date(today);
    startsAt.setDate(startsAt.getDate() + dayOffset);
    startsAt.setHours(hourStart, 0, 0, 0);
    const endsAt = new Date(today);
    endsAt.setDate(endsAt.getDate() + dayOffset);
    endsAt.setHours(hourEnd, 0, 0, 0);
    return {
      organizationId: org.id,
      staffProfileId: profileId,
      postId,
      startsAt,
      endsAt,
    };
  };

  // Смены на 14 дней вперёд — самозапись и гейт записи (пост в работе + исполнитель)
  const forwardShifts = [];
  for (let d = 0; d < 14; d++) {
    forwardShifts.push(shift(profileSergey.id, posts[0].id, 8, 16, d));
    forwardShifts.push(shift(profilePavel.id, posts[1].id, 10, 18, d));
    forwardShifts.push(shift(profileDmitry.id, posts[2].id, 9, 18, d));
  }
  await prisma.staffShift.createMany({
    data: [
      // Админ — смена без поста; бонус считается по закрытым ЗН в окне смены
      shift(profileOlga.id, null, 8, 20, 0),
      shift(profilePavel.id, posts[1].id, 10, 18, -1),
      shift(profileDmitry.id, posts[2].id, 9, 15, -2),
      ...forwardShifts,
    ],
  });

  await linkVehiclesToCatalog(prisma, org.id);
  console.log("Seed OK");
  console.log(
    "Platform:",
    "platform@washcore.local → /platform (создать мойку)",
  );
  console.log(
    "Demo wash:",
    org.name,
    `(slug=${org.slug}) — клиенты на demo.washcore.ru`,
  );
  console.log("Logins (email + DEMO_PASSWORD):");
  console.log("  platform@washcore.local → админ системы");
  console.log("  owner@demo.local        → владелец demo");
  console.log("  admin@demo.local        → администратор demo");
  console.log("  staff@demo.local        → сотрудник demo");
  console.log("  client phone +7 900 333-44-55 → клиент demo");
  if (process.env.DEMO_PASSWORD?.trim()) {
    console.log("Пароль взят из DEMO_PASSWORD (в лог не печатаем).");
  } else {
    console.log(
      "Пароль по умолчанию: WashDemo!change-me — смени через DEMO_PASSWORD + set-demo-passwords.ts",
    );
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
