-- Create enum for user roles
CREATE TYPE public.app_role AS ENUM ('admin', 'user');

-- Create enum for product categories
CREATE TYPE public.product_category AS ENUM (
  'smartphones', 'tablets', 'laptops', 'accessories', 
  'networking', 'cables', 'routers', 'modems', 'headphones', 'other'
);

-- Create enum for stock movement types
CREATE TYPE public.movement_type AS ENUM ('IN', 'OUT');

-- Create enum for notification types
CREATE TYPE public.notification_type AS ENUM ('low_stock', 'system', 'stock_update');

-- Create profiles table for additional user information
CREATE TABLE public.profiles (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  role app_role NOT NULL DEFAULT 'user',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create suppliers table
CREATE TABLE public.suppliers (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  contact_info TEXT,
  address TEXT,
  email TEXT,
  phone TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create products table
CREATE TABLE public.products (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  category product_category NOT NULL DEFAULT 'other',
  description TEXT,
  price DECIMAL(10,2) NOT NULL DEFAULT 0,
  stock_level INTEGER NOT NULL DEFAULT 0,
  min_stock_level INTEGER NOT NULL DEFAULT 10,
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  image_url TEXT,
  sku TEXT UNIQUE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create stock movements table
CREATE TABLE public.stock_movements (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  movement_type movement_type NOT NULL,
  quantity INTEGER NOT NULL,
  notes TEXT,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create notifications table
CREATE TABLE public.notifications (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  message TEXT NOT NULL,
  type notification_type NOT NULL DEFAULT 'system',
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable Row Level Security
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- Create function to check if user has specific role
CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role app_role)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 
    FROM public.profiles 
    WHERE user_id = _user_id AND role = _role AND status = 'active'
  )
$$;

-- Create function to get user role
CREATE OR REPLACE FUNCTION public.get_user_role(_user_id UUID)
RETURNS app_role
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role 
  FROM public.profiles 
  WHERE user_id = _user_id AND status = 'active'
$$;

-- RLS Policies for profiles
CREATE POLICY "Users can view their own profile" 
ON public.profiles FOR SELECT 
USING (auth.uid() = user_id);

CREATE POLICY "Admins can view all profiles" 
ON public.profiles FOR SELECT 
USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Users can update their own profile" 
ON public.profiles FOR UPDATE 
USING (auth.uid() = user_id);

CREATE POLICY "Admins can manage all profiles" 
ON public.profiles FOR ALL 
USING (public.has_role(auth.uid(), 'admin'));

-- RLS Policies for suppliers
CREATE POLICY "Authenticated users can view suppliers" 
ON public.suppliers FOR SELECT 
TO authenticated USING (true);

CREATE POLICY "Admins can manage suppliers" 
ON public.suppliers FOR ALL 
USING (public.has_role(auth.uid(), 'admin'));

-- RLS Policies for products
CREATE POLICY "Authenticated users can view products" 
ON public.products FOR SELECT 
TO authenticated USING (true);

CREATE POLICY "Admins can manage products" 
ON public.products FOR ALL 
USING (public.has_role(auth.uid(), 'admin'));

-- RLS Policies for stock movements
CREATE POLICY "Authenticated users can view stock movements" 
ON public.stock_movements FOR SELECT 
TO authenticated USING (true);

CREATE POLICY "Authenticated users can create stock movements" 
ON public.stock_movements FOR INSERT 
TO authenticated WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Admins can manage stock movements" 
ON public.stock_movements FOR ALL 
USING (public.has_role(auth.uid(), 'admin'));

-- RLS Policies for notifications
CREATE POLICY "Users can view their own notifications" 
ON public.notifications FOR SELECT 
USING (auth.uid() = user_id OR user_id IS NULL);

CREATE POLICY "Users can update their own notifications" 
ON public.notifications FOR UPDATE 
USING (auth.uid() = user_id);

CREATE POLICY "Admins can manage all notifications" 
ON public.notifications FOR ALL 
USING (public.has_role(auth.uid(), 'admin'));

-- Create function to update timestamps
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

-- Create triggers for automatic timestamp updates
CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_suppliers_updated_at
  BEFORE UPDATE ON public.suppliers
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Function to handle new user registration
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (user_id, name, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'name', NEW.email),
    CASE 
      WHEN NEW.email = 'admin@tims.com' THEN 'admin'::app_role
      ELSE 'user'::app_role
    END
  );
  RETURN NEW;
END;
$$;

-- Trigger to create profile when user signs up
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Function to create low stock notifications
CREATE OR REPLACE FUNCTION public.check_low_stock()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  -- Check if stock level is at or below minimum
  IF NEW.stock_level <= NEW.min_stock_level AND (OLD.stock_level IS NULL OR OLD.stock_level > NEW.min_stock_level) THEN
    -- Create notification for admins
    INSERT INTO public.notifications (message, type, user_id)
    SELECT 
      'Low stock alert: ' || NEW.name || ' is running low (Current: ' || NEW.stock_level || ', Min: ' || NEW.min_stock_level || ')',
      'low_stock'::notification_type,
      p.user_id
    FROM public.profiles p
    WHERE p.role = 'admin' AND p.status = 'active';
  END IF;
  
  RETURN NEW;
END;
$$;

-- Trigger for low stock notifications
CREATE TRIGGER check_low_stock_trigger
  AFTER INSERT OR UPDATE OF stock_level ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.check_low_stock();

-- Insert sample data
INSERT INTO public.suppliers (name, contact_info, address, email, phone) VALUES
  ('TechCorp Solutions', 'John Doe - Manager', '123 Tech Street, Silicon Valley', 'contact@techcorp.com', '+1-555-0101'),
  ('Global Electronics', 'Jane Smith - Sales Director', '456 Electronics Ave, New York', 'sales@globalelec.com', '+1-555-0102'),
  ('Mobile World Inc', 'Mike Johnson - Account Manager', '789 Mobile Blvd, Los Angeles', 'mike@mobileworld.com', '+1-555-0103');

INSERT INTO public.products (name, category, description, price, stock_level, min_stock_level, supplier_id, sku) VALUES
  ('iPhone 15 Pro', 'smartphones', 'Latest Apple smartphone with advanced features', 999.99, 25, 10, (SELECT id FROM public.suppliers WHERE name = 'TechCorp Solutions'), 'IP15P-001'),
  ('Samsung Galaxy S24', 'smartphones', 'Premium Android smartphone', 899.99, 15, 10, (SELECT id FROM public.suppliers WHERE name = 'Global Electronics'), 'SGS24-001'),
  ('MacBook Pro M3', 'laptops', 'Professional laptop for developers', 1999.99, 8, 5, (SELECT id FROM public.suppliers WHERE name = 'TechCorp Solutions'), 'MBP-M3-001'),
  ('iPad Air', 'tablets', 'Versatile tablet for work and entertainment', 599.99, 12, 8, (SELECT id FROM public.suppliers WHERE name = 'TechCorp Solutions'), 'IPA-001'),
  ('AirPods Pro', 'headphones', 'Wireless earbuds with noise cancellation', 249.99, 5, 15, (SELECT id FROM public.suppliers WHERE name = 'Mobile World Inc'), 'APP-001'),
  ('USB-C Cable', 'cables', 'High-speed charging cable', 19.99, 50, 20, (SELECT id FROM public.suppliers WHERE name = 'Global Electronics'), 'USBC-001'),
  ('Wireless Router', 'networking', 'High-performance Wi-Fi 6 router', 199.99, 18, 10, (SELECT id FROM public.suppliers WHERE name = 'Global Electronics'), 'WR-001');

-- Enable realtime for tables
ALTER TABLE public.products REPLICA IDENTITY FULL;
ALTER TABLE public.stock_movements REPLICA IDENTITY FULL;
ALTER TABLE public.notifications REPLICA IDENTITY FULL;

-- Add tables to realtime publication
ALTER PUBLICATION supabase_realtime ADD TABLE public.products;
ALTER PUBLICATION supabase_realtime ADD TABLE public.stock_movements;
ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;