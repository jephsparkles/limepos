import type { Product } from '@limepos/shared';
import type { Repo } from './repo/types';
/** Demo data for local development only (in-memory mode). */
export async function seedDemo(repo: Repo) {
  const at = new Date().toISOString();
  await repo.saveBusiness({ id: 'sweetmango', name: 'Sweet Mango Cafe', type: 'restaurant', createdAt: at });
  const cafe: [string, string, number, number, number, boolean][] = [
    ['Bread', 'Food', 12, 8, 40, true], ['Malta Guinness', 'Drinks', 15, 10, 30, true], ['Milo', 'Drinks', 37, 28, 12, true], ['Club Beer', 'Drinks', 15, 9, 4, true],
    ['Jollof Rice & Chicken', 'Mains', 35, 18, 0, false], ['Banku & Tilapia', 'Mains', 55, 30, 0, false], ['Waakye Special', 'Mains', 32, 16, 0, false], ['Fries', 'Sides', 15, 6, 25, true],
  ];
  for (const [i, [name, category, price, costPrice, stock, trackStock]] of cafe.entries())
    await repo.saveProduct('sweetmango', { id: `p${i + 1}`, name, category, price, costPrice, stock, trackStock, lowStockAt: 5, available: true });

  await repo.saveBusiness({ id: 'tilehub', name: 'Tile Hub Showroom', type: 'showroom', createdAt: at, ownerUid: 'o2' });
  await repo.saveStaff('tilehub', { uid: 'o2', name: 'Efua Owner', email: 'efua@tilehub.example', role: 'owner', disabled: false, createdAt: at });
  await repo.saveStaff('tilehub', { uid: 'a2', name: 'Kwesi Sales', email: 'kwesi@tilehub.example', role: 'attendant', disabled: false, createdAt: at });
  const showroom: Partial<Product>[] = [
    { sku: 'TILE-6060-MAT', name: 'Marble Porcelain Tile', group: 'Marble Porcelain', category: 'Tiles', size: '60x60cm', finish: 'Matt', unit: 'box', m2PerBox: 1.44, price: 185, costPrice: 120, stock: 40, warehouseStock: 300 },
    { sku: 'TILE-6060-GLS', name: 'Marble Porcelain Tile', group: 'Marble Porcelain', category: 'Tiles', size: '60x60cm', finish: 'Glossy', unit: 'box', m2PerBox: 1.44, price: 195, costPrice: 128, stock: 3, warehouseStock: 180 },
    { sku: 'TILE-3060-WLL', name: 'Bathroom Wall Tile', group: 'Bathroom Wall', category: 'Tiles', size: '30x60cm', finish: 'Matt', unit: 'box', m2PerBox: 1.62, price: 140, costPrice: 90, stock: 22, warehouseStock: 90 },
    { sku: 'DOOR-PAN-WHT', name: 'Panel Door', category: 'Doors', size: '2100x900mm', finish: 'White', unit: 'each', price: 1450, costPrice: 980, stock: 6, warehouseStock: 14, lowStockAt: 2 },
    { sku: 'BATH-SET-3PC', name: 'Bathroom Set (WC, basin, pedestal)', category: 'Bathroom', finish: 'White', unit: 'set', price: 2300, costPrice: 1650, stock: 4, warehouseStock: 9, lowStockAt: 2 },
    { sku: 'APP-HOB-4G', name: 'Gas Hob 4-burner', category: 'Kitchen appliances', finish: 'Black glass', unit: 'each', price: 1850, costPrice: 1300, stock: 5, warehouseStock: 7, lowStockAt: 2 },
  ];
  for (const [i, p] of showroom.entries()) await repo.saveProduct('tilehub', { id: `t${i + 1}`, trackStock: true, lowStockAt: 10, available: true, costPrice: 0, stock: 0, price: 0, name: '', category: '', ...p } as Product);
  await repo.saveCustomer('tilehub', { id: 'c1', name: 'Accra Builders Ltd', kind: 'contractor', phone: '+233245550101', email: 'orders@accrabuilders.example', address: 'East Legon, Accra', notes: 'Pays within 14 days.', createdAt: at, createdBy: 'o2' });
  await repo.saveCustomer('tilehub', { id: 'c2', name: 'Ama Serwaa', kind: 'individual', phone: '+233205550102', address: 'Tema Community 25', createdAt: at, createdBy: 'o2' });
}
