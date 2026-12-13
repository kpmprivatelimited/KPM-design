import React, { useMemo, useState } from "react";
import { SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";

const GREEN = "#123D2D";
const GREEN2 = "#1D5941";
const GOLD = "#C69A45";
const IVORY = "#F7F5EF";
const INK = "#1D2923";
const MUTED = "#78837B";

const categories = [
  { icon: "🥬", name: "Groceries" },
  { icon: "🏠", name: "Home" },
  { icon: "👗", name: "Fashion" },
  { icon: "💄", name: "Beauty" },
  { icon: "📱", name: "Electronics" },
  { icon: "🎁", name: "More" },
];
const products = [
  { id: "1", icon: "🫒", name: "Premium Cold Pressed Oil", detail: "1 L · KPM verified partner", price: "₹399", old: "₹499", tag: "20% OFF" },
  { id: "2", icon: "☕", name: "South Indian Filter Coffee", detail: "500 g · Freshly packed", price: "₹249", old: "₹299", tag: "BESTSELLER" },
  { id: "3", icon: "🍯", name: "Natural Forest Honey", detail: "500 g · Pure & natural", price: "₹329", old: "₹399", tag: "NEW" },
];

type Tab = "Home" | "Categories" | "Cart" | "Orders" | "Profile";

export default function App() {
  const [tab, setTab] = useState<Tab>("Home");
  const [query, setQuery] = useState("");
  const [cart, setCart] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const filtered = useMemo(() => products.filter(p => p.name.toLowerCase().includes(query.toLowerCase())), [query]);

  const add = (id: string) => {
    setCart(current => [...current, id]);
    setNotice("Added to your cart");
    setTimeout(() => setNotice(""), 1800);
  };

  const Header = () => (
    <View style={styles.header}>
      <View>
        <Text style={styles.brand}>KPM<Text style={styles.brandDot}>.</Text></Text>
        <Text style={styles.location}>Delivering to <Text style={styles.locationStrong}>Your location⌄</Text></Text>
      </View>
      <TouchableOpacity style={styles.headerIcon} onPress={() => setTab("Profile")}><Text style={styles.headerIconText}>♙</Text></TouchableOpacity>
    </View>
  );

  const ProductCard = ({ item }: { item: typeof products[number] }) => (
    <View style={styles.productCard}>
      <View style={styles.productArt}><Text style={styles.productEmoji}>{item.icon}</Text><Text style={styles.productTag}>{item.tag}</Text></View>
      <Text style={styles.productName}>{item.name}</Text>
      <Text style={styles.productDetail}>{item.detail}</Text>
      <View style={styles.priceRow}><Text style={styles.price}>{item.price}</Text><Text style={styles.oldPrice}>{item.old}</Text></View>
      <TouchableOpacity style={styles.addButton} onPress={() => add(item.id)}><Text style={styles.addButtonText}>＋ Add to cart</Text></TouchableOpacity>
    </View>
  );

  const Home = () => (
    <>
      <View style={styles.searchWrap}><Text style={styles.searchIcon}>⌕</Text><TextInput value={query} onChangeText={setQuery} placeholder="Search products, brands and more" placeholderTextColor="#929B94" style={styles.searchInput} /></View>
      <View style={styles.hero}>
        <View style={styles.heroCopy}><Text style={styles.heroEyebrow}>THE KPM EXPERIENCE</Text><Text style={styles.heroTitle}>Good choices.{ "\n" }Better living.</Text><Text style={styles.heroSub}>Discover quality products from trusted partners.</Text><TouchableOpacity style={styles.heroButton} onPress={() => setTab("Categories")}><Text style={styles.heroButtonText}>Explore now  →</Text></TouchableOpacity></View>
        <Text style={styles.heroArt}>✦</Text>
      </View>
      <View style={styles.sectionHeading}><Text style={styles.sectionTitle}>Shop by category</Text><TouchableOpacity onPress={() => setTab("Categories")}><Text style={styles.seeAll}>See all</Text></TouchableOpacity></View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryRow}>{categories.map(c => <TouchableOpacity key={c.name} style={styles.category} onPress={() => setTab("Categories")}><View style={styles.categoryIcon}><Text style={styles.categoryEmoji}>{c.icon}</Text></View><Text style={styles.categoryName}>{c.name}</Text></TouchableOpacity>)}</ScrollView>
      <View style={styles.sectionHeading}><View><Text style={styles.sectionTitle}>Picked for you</Text><Text style={styles.sectionSub}>Quality finds from KPM partners</Text></View><Text style={styles.seeAll}>View all</Text></View>
      <View style={styles.productGrid}>{filtered.map(p => <ProductCard key={p.id} item={p} />)}</View>
      {filtered.length === 0 && <Text style={styles.empty}>No matching products. Try another search.</Text>}
    </>
  );

  const SimplePage = ({ title, subtitle, icon }: { title: string; subtitle: string; icon: string }) => (
    <View style={styles.simplePage}><View style={styles.simpleIcon}><Text style={{fontSize:34}}>{icon}</Text></View><Text style={styles.simpleTitle}>{title}</Text><Text style={styles.simpleText}>{subtitle}</Text><Text style={styles.previewLabel}>CUSTOMER APP PREVIEW</Text></View>
  );

  const page = () => {
    if (tab === "Home") return <Home />;
    if (tab === "Categories") return <SimplePage title="Explore categories" subtitle="Browse groceries, fashion, home essentials, beauty and electronics in one place." icon="▦" />;
    if (tab === "Cart") return <SimplePage title={cart.length ? `${cart.length} item(s) in your cart` : "Your cart is waiting"} subtitle={cart.length ? "Your selected items are saved in this preview. Checkout will be connected to the KPM backend." : "Add products you love and they will appear here."} icon="🛍️" />;
    if (tab === "Orders") return <SimplePage title="Your orders" subtitle="Order history, delivery updates and tracking will appear here after backend integration." icon="📦" />;
    return <SimplePage title="Welcome to KPM" subtitle="Your profile, saved addresses, rewards and support settings will live here." icon="♙" />;
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor={GREEN} />
      <Header />
      <ScrollView style={styles.content} contentContainerStyle={styles.contentInner} showsVerticalScrollIndicator={false}>{page()}</ScrollView>
      {notice ? <View style={styles.toast}><Text style={styles.toastText}>✓  {notice}</Text></View> : null}
      <View style={styles.bottomNav}>{(["Home","Categories","Cart","Orders","Profile"] as Tab[]).map((item, i) => <TouchableOpacity key={item} style={styles.navItem} onPress={() => setTab(item)}><Text style={[styles.navIcon, tab === item && styles.navActive]}>{["⌂","▦","🛍","▤","♙"][i]}</Text><Text style={[styles.navLabel, tab === item && styles.navLabelActive]}>{item}</Text>{item === "Cart" && cart.length > 0 ? <View style={styles.cartBadge}><Text style={styles.cartBadgeText}>{cart.length}</Text></View> : null}</TouchableOpacity>)}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe:{flex:1,backgroundColor:IVORY},
  header:{backgroundColor:GREEN,paddingHorizontal:20,paddingTop:10,paddingBottom:16,flexDirection:"row",justifyContent:"space-between",alignItems:"center"},
  brand:{color:"#FFFDF7",fontSize:28,fontWeight:"900",letterSpacing:2},brandDot:{color:GOLD},
  location:{color:"#D6E0D8",fontSize:11,marginTop:2},locationStrong:{color:"#FFF",fontWeight:"700"},
  headerIcon:{width:40,height:40,borderRadius:20,backgroundColor:"#FFFFFF1C",alignItems:"center",justifyContent:"center"},headerIconText:{color:"#FFF",fontSize:22},
  content:{flex:1},contentInner:{padding:18,paddingBottom:28},
  searchWrap:{height:48,backgroundColor:"#FFF",borderRadius:14,borderWidth:1,borderColor:"#E9E7DF",flexDirection:"row",alignItems:"center",paddingHorizontal:14,marginBottom:18},
  searchIcon:{fontSize:25,color:MUTED,marginRight:8},searchInput:{flex:1,color:INK,fontSize:13},
  hero:{backgroundColor:GREEN,borderRadius:22,padding:20,minHeight:190,flexDirection:"row",overflow:"hidden",marginBottom:25},
  heroCopy:{flex:1,zIndex:1},heroEyebrow:{color:"#D9BD80",fontSize:9,fontWeight:"800",letterSpacing:1.6},heroTitle:{color:"#FFFDF7",fontSize:29,fontWeight:"800",lineHeight:34,marginTop:9},heroSub:{color:"#DCE6DE",fontSize:11,lineHeight:17,marginTop:8,maxWidth:210},
  heroButton:{backgroundColor:GOLD,borderRadius:20,alignSelf:"flex-start",paddingHorizontal:14,paddingVertical:9,marginTop:14},heroButtonText:{color:GREEN,fontSize:11,fontWeight:"800"},heroArt:{position:"absolute",right:12,top:22,color:"#FFFFFF18",fontSize:132,fontWeight:"200"},
  sectionHeading:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginBottom:13},sectionTitle:{fontSize:18,fontWeight:"800",color:INK},sectionSub:{fontSize:10,color:MUTED,marginTop:3},seeAll:{fontSize:11,color:GREEN2,fontWeight:"800"},
  categoryRow:{gap:14,paddingBottom:24},category:{alignItems:"center",width:66},categoryIcon:{width:58,height:58,borderRadius:18,backgroundColor:"#EDEDE4",alignItems:"center",justifyContent:"center"},categoryEmoji:{fontSize:24},categoryName:{fontSize:10,color:INK,marginTop:7,fontWeight:"600"},
  productGrid:{flexDirection:"row",flexWrap:"wrap",gap:12},productCard:{width:"48%",flexGrow:1,backgroundColor:"#FFF",borderRadius:17,padding:10,borderWidth:1,borderColor:"#EFEEE8",marginBottom:2},
  productArt:{height:112,borderRadius:12,backgroundColor:"#F1F1E9",alignItems:"center",justifyContent:"center",position:"relative"},productEmoji:{fontSize:47},productTag:{position:"absolute",top:8,left:8,backgroundColor:"#E6EEDB",color:GREEN,fontSize:8,fontWeight:"900",paddingHorizontal:6,paddingVertical:4,borderRadius:5},
  productName:{fontSize:12,fontWeight:"800",color:INK,marginTop:10,minHeight:32},productDetail:{fontSize:9,color:MUTED,marginTop:3},priceRow:{flexDirection:"row",alignItems:"center",gap:7,marginTop:9},price:{fontSize:15,fontWeight:"900",color:GREEN},oldPrice:{fontSize:10,color:"#9BA29C",textDecorationLine:"line-through"},
  addButton:{backgroundColor:GREEN,borderRadius:10,alignItems:"center",paddingVertical:9,marginTop:10},addButtonText:{color:"#FFF",fontSize:10,fontWeight:"800"},
  empty:{color:MUTED,textAlign:"center",padding:24},simplePage:{alignItems:"center",justifyContent:"center",paddingTop:100,paddingHorizontal:25},simpleIcon:{width:82,height:82,borderRadius:26,backgroundColor:"#E9EDE4",alignItems:"center",justifyContent:"center"},simpleTitle:{fontSize:22,fontWeight:"900",color:INK,marginTop:22,textAlign:"center"},simpleText:{fontSize:13,color:MUTED,lineHeight:21,textAlign:"center",marginTop:10},previewLabel:{fontSize:9,color:GOLD,fontWeight:"900",letterSpacing:1.5,marginTop:22},
  bottomNav:{backgroundColor:"#FFF",borderTopWidth:1,borderTopColor:"#ECEAE2",flexDirection:"row",justifyContent:"space-around",paddingTop:9,paddingBottom:8},navItem:{alignItems:"center",minWidth:55,position:"relative"},navIcon:{fontSize:19,color:"#929B94"},navActive:{color:GREEN,fontWeight:"900"},navLabel:{fontSize:9,color:"#929B94",marginTop:3},navLabelActive:{color:GREEN,fontWeight:"900"},cartBadge:{position:"absolute",top:-3,right:7,backgroundColor:GOLD,borderRadius:8,minWidth:14,height:14,alignItems:"center",justifyContent:"center"},cartBadgeText:{fontSize:8,color:GREEN,fontWeight:"900"},
  toast:{position:"absolute",bottom:75,alignSelf:"center",backgroundColor:GREEN,borderRadius:18,paddingHorizontal:16,paddingVertical:10},toastText:{color:"#FFF",fontSize:11,fontWeight:"700"},
});
