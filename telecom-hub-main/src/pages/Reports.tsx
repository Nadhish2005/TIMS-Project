import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { 
  BarChart3, 
  Download, 
  TrendingUp, 
  Package, 
  DollarSign,
  AlertTriangle,
  Activity,
  Truck
} from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';

interface ReportData {
  totalProducts: number;
  totalValue: number;
  lowStockCount: number;
  recentMovements: number;
  topCategories: { category: string; count: number; value: number }[];
  topSuppliers: { name: string; products: number; value: number }[];
  stockMovements: { date: string; in: number; out: number }[];
}

export default function Reports() {
  const { toast } = useToast();
  const [reportData, setReportData] = useState<ReportData>({
    totalProducts: 0,
    totalValue: 0,
    lowStockCount: 0,
    recentMovements: 0,
    topCategories: [],
    topSuppliers: [],
    stockMovements: [],
  });
  const [loading, setLoading] = useState(true);
  const [dateRange, setDateRange] = useState('30');

  useEffect(() => {
    fetchReportData();
  }, [dateRange]);

  const fetchReportData = async () => {
    try {
      // Calculate date range
      const endDate = new Date();
      const startDate = new Date();
      startDate.setDate(endDate.getDate() - parseInt(dateRange));

      // Fetch products data
      const { data: products, error: productsError } = await supabase
        .from('products')
        .select(`
          *,
          suppliers (name)
        `);

      if (productsError) throw productsError;

      // Fetch stock movements for the date range
      const { data: movements, error: movementsError } = await supabase
        .from('stock_movements')
        .select('*')
        .gte('created_at', startDate.toISOString())
        .lte('created_at', endDate.toISOString());

      if (movementsError) throw movementsError;

      // Calculate metrics
      const totalProducts = products?.length || 0;
      const totalValue = products?.reduce((sum, p) => sum + (p.price * p.stock_level), 0) || 0;
      const lowStockCount = products?.filter(p => p.stock_level <= p.min_stock_level).length || 0;
      const recentMovements = movements?.length || 0;

      // Group by categories
      const categoryStats = products?.reduce((acc, product) => {
        if (!acc[product.category]) {
          acc[product.category] = { count: 0, value: 0 };
        }
        acc[product.category].count += 1;
        acc[product.category].value += product.price * product.stock_level;
        return acc;
      }, {} as Record<string, { count: number; value: number }>) || {};

      const topCategories = Object.entries(categoryStats)
        .map(([category, stats]) => ({ category, ...stats }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 5);

      // Group by suppliers
      const supplierStats = products?.reduce((acc, product) => {
        const supplierName = product.suppliers?.name || 'No Supplier';
        if (!acc[supplierName]) {
          acc[supplierName] = { products: 0, value: 0 };
        }
        acc[supplierName].products += 1;
        acc[supplierName].value += product.price * product.stock_level;
        return acc;
      }, {} as Record<string, { products: number; value: number }>) || {};

      const topSuppliers = Object.entries(supplierStats)
        .map(([name, stats]) => ({ name, ...stats }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 5);

      // Group movements by date
      const movementsByDate = movements?.reduce((acc, movement) => {
        const date = new Date(movement.created_at).toISOString().split('T')[0];
        if (!acc[date]) {
          acc[date] = { in: 0, out: 0 };
        }
        if (movement.movement_type === 'IN') {
          acc[date].in += movement.quantity;
        } else {
          acc[date].out += movement.quantity;
        }
        return acc;
      }, {} as Record<string, { in: number; out: number }>) || {};

      const stockMovements = Object.entries(movementsByDate)
        .map(([date, stats]) => ({ date, ...stats }))
        .sort((a, b) => a.date.localeCompare(b.date));

      setReportData({
        totalProducts,
        totalValue,
        lowStockCount,
        recentMovements,
        topCategories,
        topSuppliers,
        stockMovements,
      });
    } catch (error) {
      console.error('Error fetching report data:', error);
      toast({
        title: "Error",
        description: "Failed to load report data",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const exportData = (type: 'csv' | 'json') => {
    let data: any;
    let filename: string;
    let contentType: string;

    if (type === 'csv') {
      // Create CSV for products summary
      const csvData = [
        ['Metric', 'Value'],
        ['Total Products', reportData.totalProducts],
        ['Total Value', `$${reportData.totalValue.toFixed(2)}`],
        ['Low Stock Items', reportData.lowStockCount],
        ['Recent Movements', reportData.recentMovements],
        [''],
        ['Top Categories', ''],
        ['Category', 'Count', 'Value'],
        ...reportData.topCategories.map(cat => [cat.category, cat.count, `$${cat.value.toFixed(2)}`]),
        [''],
        ['Top Suppliers', ''],
        ['Supplier', 'Products', 'Value'],
        ...reportData.topSuppliers.map(sup => [sup.name, sup.products, `$${sup.value.toFixed(2)}`]),
      ];
      
      data = csvData.map(row => row.join(',')).join('\n');
      filename = `inventory_report_${new Date().toISOString().split('T')[0]}.csv`;
      contentType = 'text/csv';
    } else {
      data = JSON.stringify(reportData, null, 2);
      filename = `inventory_report_${new Date().toISOString().split('T')[0]}.json`;
      contentType = 'application/json';
    }

    const blob = new Blob([data], { type: contentType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    toast({
      title: "Export Complete",
      description: `Report exported as ${filename}`,
    });
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <h1 className="text-3xl font-bold">Reports</h1>
        </div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Card key={i} className="animate-pulse">
              <CardContent className="p-6">
                <div className="h-20 bg-muted rounded"></div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold">Reports & Analytics</h1>
          <p className="text-muted-foreground">
            Comprehensive inventory insights and analytics
          </p>
        </div>
        <div className="flex items-center gap-4">
          <Select value={dateRange} onValueChange={setDateRange}>
            <SelectTrigger className="w-48">
              <SelectValue placeholder="Select date range" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="7">Last 7 days</SelectItem>
              <SelectItem value="30">Last 30 days</SelectItem>
              <SelectItem value="90">Last 90 days</SelectItem>
              <SelectItem value="365">Last year</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" onClick={() => exportData('csv')}>
            <Download className="h-4 w-4 mr-2" />
            Export CSV
          </Button>
          <Button variant="outline" onClick={() => exportData('json')}>
            <Download className="h-4 w-4 mr-2" />
            Export JSON
          </Button>
        </div>
      </div>

      {/* Overview Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Products</CardTitle>
            <Package className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{reportData.totalProducts}</div>
            <p className="text-xs text-muted-foreground">Active inventory items</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Value</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              ${reportData.totalValue.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </div>
            <p className="text-xs text-muted-foreground">Current inventory value</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Low Stock Items</CardTitle>
            <AlertTriangle className="h-4 w-4 text-destructive" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-destructive">{reportData.lowStockCount}</div>
            <p className="text-xs text-muted-foreground">Items needing attention</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Stock Movements</CardTitle>
            <Activity className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{reportData.recentMovements}</div>
            <p className="text-xs text-muted-foreground">Last {dateRange} days</p>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="categories" className="space-y-4">
        <TabsList>
          <TabsTrigger value="categories">Categories</TabsTrigger>
          <TabsTrigger value="suppliers">Suppliers</TabsTrigger>
          <TabsTrigger value="movements">Stock Movements</TabsTrigger>
        </TabsList>

        <TabsContent value="categories" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Top Categories by Value</CardTitle>
              <CardDescription>
                Product categories ranked by total inventory value
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {reportData.topCategories.map((category, index) => (
                  <div key={category.category} className="flex items-center justify-between p-4 border rounded-lg">
                    <div className="flex items-center space-x-3">
                      <div className="flex items-center justify-center w-8 h-8 rounded-full bg-primary text-primary-foreground text-sm font-medium">
                        {index + 1}
                      </div>
                      <div>
                        <h4 className="font-medium capitalize">{category.category}</h4>
                        <p className="text-sm text-muted-foreground">
                          {category.count} products
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold">
                        ${category.value.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </p>
                      <Badge variant="secondary">
                        {((category.value / reportData.totalValue) * 100).toFixed(1)}%
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="suppliers" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Top Suppliers by Value</CardTitle>
              <CardDescription>
                Suppliers ranked by total inventory value
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {reportData.topSuppliers.map((supplier, index) => (
                  <div key={supplier.name} className="flex items-center justify-between p-4 border rounded-lg">
                    <div className="flex items-center space-x-3">
                      <div className="flex items-center justify-center w-8 h-8 rounded-full bg-primary text-primary-foreground text-sm font-medium">
                        {index + 1}
                      </div>
                      <div className="flex items-center space-x-2">
                        <Truck className="h-4 w-4 text-muted-foreground" />
                        <div>
                          <h4 className="font-medium">{supplier.name}</h4>
                          <p className="text-sm text-muted-foreground">
                            {supplier.products} products
                          </p>
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold">
                        ${supplier.value.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </p>
                      <Badge variant="secondary">
                        {((supplier.value / reportData.totalValue) * 100).toFixed(1)}%
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="movements" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Stock Movement Trends</CardTitle>
              <CardDescription>
                Daily stock in/out movements for the selected period
              </CardDescription>
            </CardHeader>
            <CardContent>
              {reportData.stockMovements.length === 0 ? (
                <div className="text-center py-8">
                  <Activity className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                  <h3 className="text-lg font-semibold mb-2">No movements found</h3>
                  <p className="text-muted-foreground">
                    No stock movements recorded in the selected period.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {reportData.stockMovements.map((movement) => (
                    <div key={movement.date} className="flex items-center justify-between p-4 border rounded-lg">
                      <div>
                        <h4 className="font-medium">
                          {new Date(movement.date).toLocaleDateString()}
                        </h4>
                        <p className="text-sm text-muted-foreground">
                          Total movements: {movement.in + movement.out}
                        </p>
                      </div>
                      <div className="flex items-center space-x-4">
                        <div className="text-right">
                          <p className="text-sm text-green-600 font-medium">
                            +{movement.in} IN
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-sm text-red-600 font-medium">
                            -{movement.out} OUT
                          </p>
                        </div>
                        <Badge variant={movement.in > movement.out ? 'default' : 'secondary'}>
                          Net: {movement.in - movement.out > 0 ? '+' : ''}{movement.in - movement.out}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}