"use client";

import { Button } from "@/components/ui/button";
import useCheckout from "@/features/select-lens/mutations/useCheckout";
import useAddProductToCart from "@/features/select-lens/mutations/useAddProductToCart";
import { useIsLoggedInCustomer } from "@/features/auth";
import { cn } from "@/lib/utils";

interface BuyNowProps {
  product_color_id: string;
  disabled?: boolean;
  className?: string;
}

const BuyNow = ({ product_color_id, disabled, className }: BuyNowProps) => {
  const isCustomer = useIsLoggedInCustomer();


  const { mutate: checkout, isPending: isCheckingOut } = useCheckout();
  const { mutate: addToCart, isPending: isAddingToCart } = useAddProductToCart();

  const isPending = isCheckingOut || isAddingToCart;

  const handleClick = () => {
    const payload = {
      product_color_id,
      frame_only: true,
      save_prescription: false,
    };
    // Public cart add works for guests and non-customer accounts; only
    // confirmed customers should call the role-protected checkout endpoint.
    if (isCustomer) {
      checkout(payload);
    } else {
      addToCart({ ...payload, redirectTo: "checkout" });
    }
  };

  return (
    <Button
      variant="default"
      size="lg"
      className={cn("px-6", className)}
      onClick={handleClick}
      disabled={disabled || isPending}
    >
      {isPending ? "Processing..." : "Buy Now"}
    </Button>
  );
};

export default BuyNow;
