import { Layout } from "@/components/Layout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";
import { Smartphone, Shield, ArrowRight } from "lucide-react";

const Index = () => {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <Card className="max-w-md">
        <CardContent className="p-8 text-center">
          <div className="flex items-center justify-center space-x-2 mb-6">
            <Smartphone className="h-8 w-8 text-primary" />
            <Shield className="h-8 w-8 text-primary" />
          </div>
          <h1 className="text-2xl font-bold mb-2">Welcome to TIMS</h1>
          <p className="text-muted-foreground mb-6">
            Telecom Inventory Management System
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Please sign in to access your inventory dashboard and manage your telecom products.
          </p>
          <Button asChild className="w-full">
            <Link to="/auth" className="flex items-center justify-center">
              Get Started
              <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
};

export default Index;
