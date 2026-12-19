export const Acc = {
  Cash: '1101',
  Bank: '1102',
  AR: '1103',
  FinanceReceivable: '1104',
  NewInventory: '1105',
  UsedInventory: '1106',
  VehiclesInTransit: '1107',
  VATInput: '1108',
  AP: '2101',
  CustomerDeposits: '2102',
  ConsignorsPayable: '2103',
  VATOutput: '2104',
  VATPayable: '2105',
  AccruedCommissions: '2106',
  Capital: '3101',
  RetainedEarnings: '3102',
  NewCarSales: '4101',
  UsedCarSales: '4102',
  ConsignmentCommissionRev: '4103',
  SalesReturns: '4104',
  AddOnAndFiRevenue: '4105',
  FxGain: '4106',
  COGS: '5101',
  OperatingExp: '5102',
  CommissionExp: '5103',
  NonCapTransportExp: '5104',
  SalariesExp: '5105',
  DepreciationExp: '5106',
  EosAndGosiExp: '5107',
  FxLoss: '5108',
  ZakatExp: '5109',
  EmployeeCustodies: '1109',
  ChecksUnderCollection: '1110',
  PartsInventory: '1111',
  ImportClearing: '1112',
  FixedAssetsCost: '1201',
  AccumulatedDepreciation: '1202',
  ChecksPayable: '2107',
  SalariesPayable: '2108',
  GosiPayable: '2109',
  EndOfServiceProvision: '2110',
  ZakatAndWhtPayable: '2111',
} as const;

export type AccountCode = (typeof Acc)[keyof typeof Acc];

export function getInventoryAccountForCondition(condition: string): AccountCode {
  return condition === 'USED' ? Acc.UsedInventory : Acc.NewInventory;
}

export function getSalesAccountForCondition(condition: string): AccountCode {
  return condition === 'USED' ? Acc.UsedCarSales : Acc.NewCarSales;
}
