import { getApiClient, getErrorMessage, RequestError } from "@/lib/api";
import ENDPOINTS from "@/lib/endpoints";
import { toast } from "@/lib/hooks/use-toast";
import { useAppDispatch } from "@/store";
import { setItemToDelete } from "@/store/cart.slice";
import { useMutation, useQueryClient } from "@tanstack/react-query";

type CartCache = {
  cart_items?: Array<{ id: string }>;
  [key: string]: unknown;
};

const useRemoveProductFromCart = () => {
  const api = getApiClient();
  const dispatch = useAppDispatch();
  const queryClient = useQueryClient();
  const cartQueryKey = [ENDPOINTS.cart.fetch_items];

  return useMutation({
    mutationFn: async (cart_item_id: string) => {
      if (!cart_item_id) {
        throw new Error("Cart item ID is required");
      }
      const response = await api.delete(
        ENDPOINTS.cart.remove_product(cart_item_id),
      );
      return response.data;
    },
    onMutate: async (cart_item_id: string) => {
      // Optimistically drop the row so the UI never shows an item that the
      // server has already deleted, even if the follow-up refetch is slow.
      await queryClient.cancelQueries({ queryKey: cartQueryKey });
      const previous = queryClient.getQueryData<CartCache>(cartQueryKey);
      if (previous?.cart_items) {
        queryClient.setQueryData<CartCache>(cartQueryKey, {
          ...previous,
          cart_items: previous.cart_items.filter(
            (item) => item.id !== cart_item_id,
          ),
        });
      }
      return { previous };
    },
    onSuccess: (data) => {
      toast({
        description: data.message || "Item removed from cart",
        variant: "success",
      });
      dispatch(setItemToDelete(null));
    },
    onError: (error: RequestError, _cartItemId, context) => {
      // Roll back the optimistic removal if the server rejected the delete.
      if (context?.previous) {
        queryClient.setQueryData(cartQueryKey, context.previous);
      }
      const message = getErrorMessage(error);
      toast({
        description: message,
        variant: "destructive",
      });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: cartQueryKey });
      queryClient.invalidateQueries({
        queryKey: [ENDPOINTS.cart.checkout_preview],
      });
    },
  });
};
export default useRemoveProductFromCart;
