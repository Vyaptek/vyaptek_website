import { useState } from 'react';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import Modal from './components/Modal';
import EnquiryForm from './components/EnquiryForm';
import HomePage from './pages/HomePage';
import ProductPage from './pages/ProductPage';
import NotFoundPage from './pages/NotFoundPage';
import { getProduct } from './data/products';
import type { EnquiryProduct, PageId, ProductId } from './types';

interface EnquiryState { open: boolean; product: EnquiryProduct | null; nonce: number }

export default function Site({ page }: { page: PageId }) {
  const [homeProduct, setHomeProduct] = useState<ProductId>('hms');
  const [enquiry, setEnquiry] = useState<EnquiryState>({ open: false, product: null, nonce: 0 });
  const pageProduct: ProductId | null = page === 'hms' || page === 'pms' ? page : null;
  const theme: ProductId = pageProduct ?? homeProduct;

  const openEnquiry = (product: EnquiryProduct | null) => setEnquiry((s) => ({ open: true, product, nonce: s.nonce + 1 }));
  const closeEnquiry = () => setEnquiry((s) => ({ ...s, open: false }));

  return (
    <div className="site" data-theme={theme}>
      <Navbar current={page} onOpenEnquiry={() => openEnquiry(pageProduct)} />
      <main id="main" tabIndex={-1}>
        {page === 'home' && <HomePage selected={homeProduct} onSelect={setHomeProduct} onOpenEnquiry={openEnquiry} />}
        {pageProduct && <ProductPage product={getProduct(pageProduct)} onOpenEnquiry={() => openEnquiry(pageProduct)} />}
        {page === 'not-found' && <NotFoundPage />}
      </main>
      <Footer />
      <Modal open={enquiry.open} onClose={closeEnquiry} label="Request a demo">
        <EnquiryForm key={enquiry.nonce} initialProduct={enquiry.product} onDone={closeEnquiry} />
      </Modal>
    </div>
  );
}
