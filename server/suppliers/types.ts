export interface SupplierStatus {
  provider: string;
  envConfigured: boolean;
  connected: boolean;
  docsVerified: boolean;
  orderEndpointVerified?: boolean;
  orderLiveEnabled?: boolean;
  orderBaseUrl?: string;
  missingEnv: string[];
  message: string;
}

export interface SupplierService {
  code: string;
  platformId?: number;
  name: string;
  minPrice: number | null;
  availableStock: number | null;
}

export interface SupplierCountry {
  code: string;
  countryId?: number;
  name: string;
  isoCode: string;
  price: number;
  stock: number;
}

export interface SupplierOperator {
  code: string;
  operatorId?: number;
  name: string;
  price: number;
  stock: number;
}

export interface SupplierProduct {
  id: number;
  name: string;
  price: number;
  stock: number;
  operatorName?: string;
}

export interface SupplierOrderRequest {
  serviceCode: string;
  countryCode: string;
  operatorCode: string;
  quantity: number;
  countryId?: number;
  platformId?: number;
  operatorId?: number;
  productId?: number;
  serviceName?: string;
  countryName?: string;
  price?: number;
}

export interface SupplierOrderCreated {
  orderId: string;
  phone: string;
  price: number;
  walletBalance: number | null;
}

export interface SupplierCheckResult {
  orderId: string;
  otpCode: string | null;
  status: string;
  rawStatus?: string;
  phone?: string;
}

export interface SupplierResendResult {
  orderId: string;
  noOtp?: boolean;
  cooldown?: boolean;
  waitSeconds?: number;
  expired?: boolean;
}

export interface SupplierCancelResult {
  orderId: string;
  walletBalance?: number | null;
  walletBalanceFormatted?: string | null;
  cooldown?: boolean;
  waitSeconds?: number;
  hasOtp?: boolean;
}

export interface SupplierResult<T> {
  ok: boolean;
  connected: boolean;
  code: 'OK' | 'SUPPLIER_NOT_CONNECTED' | 'SUPPLIER_ERROR' | 'ORDER_LIVE_DISABLED';
  message: string;
  data: T;
}

export interface SupplierAdapter {
  readonly providerName: string;
  getStatus(): SupplierStatus;
  getBalance(): Promise<SupplierResult<{ balance: number; currency: string } | null>>;
  getServices(search?: string): Promise<SupplierResult<SupplierService[]>>;
  getCountries(serviceCode?: string): Promise<SupplierResult<SupplierCountry[]>>;
  getOperators(countryId: string, platformId: string): Promise<SupplierResult<SupplierOperator[]>>;
  getProducts(countryId: string, platformId: string): Promise<SupplierResult<SupplierProduct[]>>;
  createOrder(input: SupplierOrderRequest): Promise<SupplierResult<SupplierOrderCreated | null>>;
  checkOtp(supplierOrderId: string): Promise<SupplierResult<SupplierCheckResult | null>>;
  resendOtp(supplierOrderId: string): Promise<SupplierResult<SupplierResendResult | null>>;
  cancelOrder(supplierOrderId: string): Promise<SupplierResult<SupplierCancelResult | null>>;
  getHistory(): Promise<SupplierResult<unknown[]>>;
}
