import { mount } from 'svelte'
import Review from './Review.svelte'
import Product from './Product.svelte'
import '../../packages/themes/css/sent-tech.css'
import './host.css'

mount(document.body.hasAttribute('data-product') ? Product : Review, {target:document.body})
