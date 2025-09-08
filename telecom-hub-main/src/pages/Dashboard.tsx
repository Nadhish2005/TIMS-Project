import { useEffect, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { 
  Package, 
  Truck, 
  Users,
  AlertTriangle,
  TrendingUp,
  DollarSign,
} from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';

interface DashboardStats {
  totalProducts: number;
  totalSuppliers: number;
  totalUsers: number;
  lowStockProducts: number;
  totalValue: number;
  recentMovements: number;
}

interface LowStockProduct {
  id: string;
  name: string;
  stock_level: number;
  min_stock_level: number;
  category: string;
}

export default function Dashboard() {
  const { isAdmin } = useAuth();
  const { toast } = useToast();
  const [stats, setStats] = useState<DashboardStats>({
    totalProducts: 0,
    totalSuppliers: 0,
    totalUsers: 0,
    lowStockProducts: 0,
    totalValue: 0,
    recentMovements: 0,
  });
  const [lowStockItems, setLowStockItems] = useState<LowStockProduct[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchDashboardData();
    
    // Set up real-time subscriptions
    const productsChannel = supabase
      .channel('dashboard-products')
      .on('postgres_changes', { 
        event: '*',
        schema: 'public',
        table: 'products'
      }, () => {
        fetchDashboardData();
      })
      .subscribe();

    const movementsChannel = supabase
      .channel('dashboard-movements')
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'stock_movements'
      }, () => {
        fetchDashboardData();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(productsChannel);
      supabase.removeChannel(movementsChannel);
    };
  }, []);

  const fetchDashboardData = async () => {
    try {
      // Fetch products data
      const { data: products, error: productsError } = await supabase
        .from('products')
        .select('*');

      if (productsError) throw productsError;

      // Fetch suppliers count
      const { count: suppliersCount, error: suppliersError } = await supabase
        .from('suppliers')
        .select('*', { count: 'exact', head: true });

      if (suppliersError) throw suppliersError;

      // Fetch users count (admin only)
      let usersCount = 0;
      if (isAdmin) {
        const { count, error: usersError } = await supabase
          .from('profiles')
          .select('*', { count: 'exact', head: true });

        if (usersError) throw usersError;
        usersCount = count || 0;
      }

      // Fetch recent stock movements
      const { count: movementsCount, error: movementsError } = await supabase
        .from('stock_movements')
        .select('*', { count: 'exact', head: true })
        .gte('created_at', new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString());

      if (movementsError) throw movementsError;

      // Calculate stats
      const lowStock = products?.filter(p => p.stock_level <= p.min_stock_level) || [];
      const totalValue = products?.reduce((sum, p) => sum + (p.price * p.stock_level), 0) || 0;

      setStats({
        totalProducts: products?.length || 0,
        totalSuppliers: suppliersCount || 0,
        totalUsers: usersCount,
        lowStockProducts: lowStock.length,
        totalValue,
        recentMovements: movementsCount || 0,
      });

      setLowStockItems(lowStock.slice(0, 5)); // Show top 5 low stock items
    } catch (error) {
      console.error('Error fetching dashboard data:', error);
      toast({
        title: "Error",
        description: "Failed to load dashboard data",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const statCards = [
    {
      title: 'Total Products',
      value: stats.totalProducts,
      icon: Package,
      description: 'Active products in inventory',
    },
    {
      title: 'Suppliers',
      value: stats.totalSuppliers,
      icon: Truck,
      description: 'Registered suppliers',
    },
    ...(isAdmin ? [{
      title: 'Users',
      value: stats.totalUsers,
      icon: Users,
      description: 'System users',
    }] : []),
    {
      title: 'Low Stock Items',
      value: stats.lowStockProducts,
      icon: AlertTriangle,
      description: 'Products below minimum stock',
      variant: stats.lowStockProducts > 0 ? 'destructive' : 'default',
    },
    {
      title: 'Inventory Value',
      value: `$${stats.totalValue.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
      icon: DollarSign,
      description: 'Total inventory value',
    },
    {
      title: 'Weekly Movements',
      value: stats.recentMovements,
      icon: TrendingUp,
      description: 'Stock movements this week',
    },
  ];

  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold">Dashboard</h1>
          <p className="text-muted-foreground">Overview of your inventory system</p>
        </div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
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
    <div className="space-y-4 sm:space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold">Dashboard</h1>
        <p className="text-muted-foreground text-sm sm:text-base">
          Welcome to your inventory management system
        </p>
      </div>

      {/* Stats Cards */}
      <div className="grid gap-3 sm:gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
        {statCards.map((stat, index) => (
          <Card key={index}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 p-4 sm:p-6">
              <CardTitle className="text-xs sm:text-sm font-medium">
                {stat.title}
              </CardTitle>
              <stat.icon className="h-4 w-4 text-muted-foreground flex-shrink-0" />
            </CardHeader>
            <CardContent className="p-4 sm:p-6 pt-0">
              <div className="text-lg sm:text-2xl font-bold break-words">{stat.value}</div>
              <p className="text-xs text-muted-foreground">
                {stat.description}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Low Stock Alert */}
      {stats.lowStockProducts > 0 && (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>
            <strong>{stats.lowStockProducts} products</strong> are running low on stock. 
            Immediate restocking may be required.
          </AlertDescription>
        </Alert>
      )}

      {/* Low Stock Items */}
      {lowStockItems.length > 0 && (
        <Card>
          <CardHeader className="p-4 sm:p-6">
            <CardTitle className="text-lg sm:text-xl">Low Stock Items</CardTitle>
            <CardDescription>
              Products that need immediate attention
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4 sm:p-6">
            <div className="space-y-3 sm:space-y-4">
              {lowStockItems.map((product) => (
                <div key={product.id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between p-3 border rounded-lg space-y-2 sm:space-y-0">
                  <div className="flex-1 min-w-0">
                    <h4 className="font-medium truncate">{product.name}</h4>
                    <p className="text-sm text-muted-foreground">
                      Category: {product.category}
                    </p>
                  </div>
                  <div className="flex items-center space-x-2 flex-shrink-0">
                    <Badge variant="outline" className="text-xs">
                      Stock: {product.stock_level}
                    </Badge>
                    <Badge variant="destructive" className="text-xs">
                      Min: {product.min_stock_level}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}