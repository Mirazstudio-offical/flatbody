// Стопки предметов не должны ни пропадать, ни дублироваться. Запуск: npx tsx scripts/inventory_stack_test.ts
const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => store.set(k, String(v)),
  removeItem: (k: string) => store.delete(k),
};

async function main() {
  await import('../src/softbodyDamage'); // порядок загрузки: иначе цикл импортов
  const I = await import('../src/items');
  const ID = 'cartridge'; // патроны: единственный каталожный предмет, который игра сама складывает в стопку
  let failed = 0;

  const make = (count = 10) => {
    const player: any = { inventory: I.createDefaultPlayerInventory().map(() => null), needs: {}, x: 0, y: 0, angle: 0, activeHand: 'right' };
    player.inventory[0] = { ...I.createItem(ID, count), volume: 0.01, weight: 0.01 }; // чтобы стопка влезала в карман
    const world: any = { groundItems: [] };
    return { player, world };
  };
  const total = (p: any, w?: any) =>
    [...p.inventory, p.leftHandItem, p.rightHandItem, ...(w?.groundItems ?? []).map((g: any) => g.item)]
      .filter((x: any) => x && x.itemId === ID)
      .reduce((n: number, x: any) => n + x.count, 0);
  const check = (name: string, actual: unknown, expected: unknown) => {
    const ok = actual === expected;
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${actual}${ok ? '' : ` (ждали ${expected})`}`);
  };

  {
    const { player, world } = make();
    I.dropItemFromPlayer(player, 0, world, 1);
    check('выбросить 1: в слоте', player.inventory[0]?.count, 9);
    check('выбросить 1: всего', total(player, world), 10);
  }
  {
    const { player } = make();
    I.takeOneToHand(player, 0, 'right');
    check('взять в пустую руку: в руке', player.rightHandItem.count, 1);
    check('взять в пустую руку: в слоте', player.inventory[0].count, 9);
    I.stowItemFromHandToPockets(player, 'right');
    check('убрать обратно: стопка собралась', player.inventory[0].count, 10);
  }
  {
    const { player } = make();
    player.rightHandItem = { ...I.createItem('flashlight', 1), volume: 0.01, weight: 0.01 };
    I.takeOneToHand(player, 0, 'right');
    check('занятая рука: взята штука', player.rightHandItem.itemId, ID);
    check('занятая рука: фонарь не пропал', player.inventory.some((x: any) => x?.itemId === 'flashlight'), true);
    check('занятая рука: всего', total(player), 10);
  }
  {
    const { player } = make();
    const n = player.inventory.length;
    for (let i = 1; i < n; i++) player.inventory[i] = I.createItem('flashlight', 1);
    player.rightHandItem = I.createItem('zippo_lighter', 1);
    const res = I.takeOneToHand(player, 0, 'right');
    check('некуда убрать: отказ', res.success, false);
    check('некуда убрать: стопка цела', player.inventory[0].count, 10);
    check('некуда убрать: зажигалка в руке', player.rightHandItem.itemId, 'zippo_lighter');
  }
  {
    const { player } = make();
    player.rightHandItem = I.removeItemFromPlayer(player, 0, 10);
    const piece = I.takeOneFromHand(player, 'right')!;
    check('одна из стопки в руке', `${piece.count}/${player.rightHandItem.count}`, '1/9');
    I.returnToHand(player, 'right', piece);
    check('откат в руку', player.rightHandItem.count, 10);
  }
  {
    const { player } = make();
    const bag = I.createItem('plastic_bag', 1);
    I.addItemToContainer(bag, I.removeItemFromPlayer(player, 0, 10)!);
    check('стопка в пакет', bag.contents![0].count, 10);
    const one = I.removeItemFromContainer(bag, 0, 1)!;
    check('одна из пакета', `${one.count}/${bag.contents![0].count}`, '1/9');
  }

  console.log(failed ? `Провалено проверок: ${failed}` : 'Все проверки прошли');
  process.exit(failed ? 1 : 0);
}

main();
